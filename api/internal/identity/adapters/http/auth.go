package authhttp

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/netip"
	"strconv"
	"time"

	"github.com/opusdvs/fitlix/api/internal/identity/application"
	"github.com/opusdvs/fitlix/api/internal/identity/domain"
	httpapi "github.com/opusdvs/fitlix/api/internal/platform/http"
)

const cookieName = "__Host-fitlix_session"

type Handler struct {
	Auth   application.Auth
	Origin string
}

func (h Handler) Register(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/v1/auth/codes", h.handle(h.requestCode))
	mux.HandleFunc("POST /api/v1/auth/sessions", h.handle(h.login))
	mux.HandleFunc("GET /api/v1/auth/session", h.handle(h.session))
	mux.HandleFunc("DELETE /api/v1/auth/session", h.handle(h.logout))
	mux.HandleFunc("PATCH /api/v1/profile", h.handle(h.updateProfile))
	mux.HandleFunc("POST /api/v1/account/deletion-codes", h.handle(h.requestDeletionCode))
	mux.HandleFunc("POST /api/v1/account/deletion", h.handle(h.deleteAccount))
}

func (h Handler) handle(action func(http.ResponseWriter, *http.Request) error) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		if r.Method != http.MethodGet && r.Method != http.MethodHead &&
			(len(r.Header.Values("Origin")) != 1 || r.Header.Get("Origin") != h.Origin) {
			httpapi.WriteError(w, 403, "forbidden")
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 12*time.Second)
		defer cancel()
		err := action(w, r.WithContext(ctx))
		var limit domain.RateLimit
		switch {
		case err == nil:
		case errors.Is(err, domain.ErrInvalidRequest):
			httpapi.WriteError(w, 400, "invalid_request")
		case errors.Is(err, domain.ErrInvalidCode):
			httpapi.WriteError(w, 401, "invalid_code")
		case errors.Is(err, domain.ErrUnauthorized):
			httpapi.WriteError(w, 401, "unauthorized")
		case errors.Is(err, domain.ErrForbidden):
			httpapi.WriteError(w, 403, "forbidden")
		case errors.As(err, &limit):
			w.Header().Set("Retry-After", strconv.Itoa(int(limit.RetryAfter/time.Second)))
			httpapi.WriteError(w, 429, "rate_limited")
		default:
			httpapi.WriteError(w, 503, "unavailable")
		}
	}
}

func decode(w http.ResponseWriter, r *http.Request, target any) error {
	if !httpapi.DecodeJSON(w, r, target) {
		return domain.ErrInvalidRequest
	}
	return nil
}

func (h Handler) requestCode(w http.ResponseWriter, r *http.Request) error {
	var body struct {
		Email string `json:"email"`
	}
	if err := decode(w, r, &body); err != nil {
		return err
	}
	ip, err := clientIP(r)
	if err != nil {
		return err
	}
	if err := h.Auth.RequestCode(r.Context(), body.Email, ip); err != nil {
		return err
	}
	w.WriteHeader(http.StatusNoContent)
	return nil
}

func clientIP(r *http.Request) (netip.Addr, error) {
	// Caddy replaces incoming X-Forwarded-For with the direct client address.
	ip, err := netip.ParseAddr(r.Header.Get("X-Forwarded-For"))
	if err != nil {
		peer, err := netip.ParseAddrPort(r.RemoteAddr)
		if err != nil {
			return netip.Addr{}, domain.ErrInvalidRequest
		}
		ip = peer.Addr()
	}
	return ip.Unmap(), nil
}

func (h Handler) login(w http.ResponseWriter, r *http.Request) error {
	var body struct {
		Email string `json:"email"`
		Code  string `json:"code"`
	}
	if err := decode(w, r, &body); err != nil {
		return err
	}
	token, err := h.Auth.Login(r.Context(), body.Email, body.Code)
	if err != nil {
		return err
	}
	setSessionCookie(w, token, int(domain.SessionTTL/time.Second))
	w.WriteHeader(http.StatusNoContent)
	return nil
}

func setSessionCookie(w http.ResponseWriter, token string, maxAge int) {
	http.SetCookie(w, &http.Cookie{
		Name:     cookieName,
		Value:    token,
		Path:     "/",
		MaxAge:   maxAge,
		HttpOnly: true,
		Secure:   true,
		SameSite: http.SameSiteLaxMode,
	})
}

type profile struct {
	Name  *string `json:"name"`
	Email string  `json:"email"`
}

func (h Handler) currentSession(r *http.Request) (application.Session, error) {
	cookie, err := r.Cookie(cookieName)
	if err != nil {
		return application.Session{}, domain.ErrUnauthorized
	}
	return h.Auth.Session(r.Context(), cookie.Value)
}

// SessionRoutes keeps the raw mux and the session token out of module registration.
func (h Handler) SessionRoutes(mux *http.ServeMux) httpapi.SessionRoutes {
	return func(pattern string, action httpapi.SessionHandler) {
		mux.HandleFunc(pattern, h.requireSession(action))
	}
}

// Writes also require the Origin check in handle and the session's CSRF token.
func (h Handler) requireSession(next httpapi.SessionHandler) http.HandlerFunc {
	return h.handle(func(w http.ResponseWriter, r *http.Request) error {
		if r.Method == http.MethodGet || r.Method == http.MethodHead {
			session, err := h.currentSession(r)
			if err != nil {
				return err
			}
			return next(w, r, session.User.ID)
		}
		cookie, err := r.Cookie(cookieName)
		if err != nil {
			return domain.ErrUnauthorized
		}
		user, err := h.Auth.AuthorizeChange(r.Context(), cookie.Value, csrfToken(r))
		if err != nil {
			return err
		}
		return next(w, r, user.ID)
	})
}

func (h Handler) session(w http.ResponseWriter, r *http.Request) error {
	session, err := h.currentSession(r)
	if err != nil {
		return err
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(struct {
		profile
		UserID    string `json:"userId"`
		CSRFToken string `json:"csrfToken"`
	}{
		profile:   profile{Name: session.User.Name, Email: session.User.Email},
		UserID:    strconv.FormatInt(session.User.ID, 10),
		CSRFToken: session.CSRFToken,
	})
	return nil
}

func csrfToken(r *http.Request) string {
	values := r.Header.Values("X-CSRF-Token")
	if len(values) != 1 {
		return ""
	}
	return values[0]
}

func (h Handler) logout(w http.ResponseWriter, r *http.Request) error {
	cookie, err := r.Cookie(cookieName)
	if err != nil {
		err = domain.ErrUnauthorized
	} else {
		err = h.Auth.Logout(r.Context(), cookie.Value, csrfToken(r))
	}
	return finishSession(w, err)
}

func finishSession(w http.ResponseWriter, err error) error {
	if err == nil || errors.Is(err, domain.ErrUnauthorized) {
		setSessionCookie(w, "", -1)
	}
	if err != nil {
		return err
	}
	w.WriteHeader(http.StatusNoContent)
	return nil
}

func (h Handler) updateProfile(w http.ResponseWriter, r *http.Request) error {
	cookie, err := r.Cookie(cookieName)
	if err != nil {
		return domain.ErrUnauthorized
	}
	// A missing name is invalid, an explicit null clears the name.
	var body map[string]*string
	if err := decode(w, r, &body); err != nil {
		return err
	}
	name, ok := body["name"]
	if !ok || len(body) != 1 {
		return domain.ErrInvalidRequest
	}
	user, err := h.Auth.UpdateProfile(r.Context(), cookie.Value, csrfToken(r), name)
	if err != nil {
		return err
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(profile{Name: user.Name, Email: user.Email})
	return nil
}

func (h Handler) requestDeletionCode(w http.ResponseWriter, r *http.Request) error {
	cookie, err := r.Cookie(cookieName)
	if err != nil {
		return finishSession(w, domain.ErrUnauthorized)
	}
	if r.ContentLength != 0 {
		return domain.ErrInvalidRequest
	}
	ip, err := clientIP(r)
	if err != nil {
		return err
	}
	err = h.Auth.RequestDeletionCode(r.Context(), cookie.Value, csrfToken(r), ip)
	if errors.Is(err, domain.ErrUnauthorized) {
		return finishSession(w, err)
	}
	if err != nil {
		return err
	}
	w.WriteHeader(http.StatusNoContent)
	return nil
}

func (h Handler) deleteAccount(w http.ResponseWriter, r *http.Request) error {
	cookie, err := r.Cookie(cookieName)
	if err != nil {
		return finishSession(w, domain.ErrUnauthorized)
	}
	var body struct {
		Code string `json:"code"`
	}
	if err := decode(w, r, &body); err != nil {
		return err
	}
	err = h.Auth.DeleteAccount(r.Context(), cookie.Value, csrfToken(r), body.Code)
	if errors.Is(err, domain.ErrInvalidCode) {
		httpapi.WriteError(w, http.StatusUnprocessableEntity, "invalid_code")
		return nil
	}
	return finishSession(w, err)
}
