package tests

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"strings"
	"testing"
	"time"

	"github.com/getkin/kin-openapi/openapi3"
	"github.com/getkin/kin-openapi/openapi3filter"
	"github.com/getkin/kin-openapi/routers"
	"github.com/getkin/kin-openapi/routers/legacy"
	authhttp "github.com/opusdvs/fitlix/api/internal/identity/adapters/http"
	"github.com/opusdvs/fitlix/api/internal/identity/application"
	"github.com/opusdvs/fitlix/api/internal/identity/domain"
	httpapi "github.com/opusdvs/fitlix/api/internal/platform/http"
)

func contractRouter(t *testing.T) routers.Router {
	t.Helper()
	doc, err := openapi3.NewLoader().LoadFromFile("../../contracts/openapi.yaml")
	if err != nil {
		t.Fatal(err)
	}
	if err := doc.Validate(t.Context()); err != nil {
		t.Fatal(err)
	}
	router, err := legacy.NewRouter(doc)
	if err != nil {
		t.Fatal(err)
	}
	return router
}

func contractInput(t *testing.T, router routers.Router, req *http.Request) *openapi3filter.RequestValidationInput {
	t.Helper()
	route, params, err := router.FindRoute(req)
	if err != nil {
		t.Fatal(err)
	}
	return &openapi3filter.RequestValidationInput{Request: req, Route: route, PathParams: params,
		Options: &openapi3filter.Options{AuthenticationFunc: openapi3filter.NoopAuthenticationFunc}}
}

func checkContract(t *testing.T, router routers.Router, handler http.Handler, req *http.Request, status int) *httptest.ResponseRecorder {
	t.Helper()
	input := contractInput(t, router, req)
	if status < 400 {
		if err := openapi3filter.ValidateRequest(t.Context(), input); err != nil {
			t.Fatal(err)
		}
	}
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, req)
	res := w.Result()
	defer res.Body.Close()
	if res.StatusCode != status {
		t.Fatalf("got %d, want %d", res.StatusCode, status)
	}
	if res.Header.Get("Cache-Control") != "no-store" {
		t.Fatal("cacheable response")
	}
	if err := openapi3filter.ValidateResponse(t.Context(), &openapi3filter.ResponseValidationInput{
		RequestValidationInput: input, Status: res.StatusCode, Header: res.Header, Body: res.Body,
		Options: &openapi3filter.Options{IncludeResponseStatus: true},
	}); err != nil {
		t.Fatal(err)
	}
	return w
}

func TestHealthContract(t *testing.T) {
	router := contractRouter(t)
	for _, tc := range []struct {
		name string
		ping error
		code int
	}{
		{"ready", nil, http.StatusOK},
		{"offline", errors.New("offline"), http.StatusServiceUnavailable},
	} {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodGet, "/api/v1/health", nil)
			handler := httpapi.NewHandler(func(context.Context) error { return tc.ping })
			checkContract(t, router, handler, req, tc.code)
		})
	}
}

type authStore struct {
	code, session, deletionCode []byte
	user                        domain.User
	err                         error
	revokeErr                   error
}

func (s *authStore) ReserveRequest(context.Context, domain.CodeTarget, netip.Addr) (int64, error) {
	return 1, s.err
}
func (s *authStore) ReplaceCode(_ context.Context, target domain.CodeTarget, _ int64, digest []byte) error {
	if target.IsDeletion() {
		s.deletionCode = digest
	} else {
		s.code = digest
	}
	return nil
}
func (s *authStore) Write(_ context.Context, write func(application.Deletion) error) error {
	return write(application.Deletion{Identity: s, Workouts: s, Exercises: s})
}

func (s *authStore) LockCode(_ context.Context, target domain.CodeTarget) (int64, []byte, error) {
	if target.Email != s.user.Email || !bytes.Equal(s.session, target.SessionDigest) {
		return 0, nil, domain.ErrUnauthorized
	}
	return s.user.ID, s.deletionCode, nil
}

func (s *authStore) RecordFailure(context.Context, domain.CodeTarget) error { return nil }
func (s *authStore) ClearCodes(context.Context, string) error               { return nil }
func (s *authStore) DeleteForUser(context.Context, int64) error             { return nil }

func (s *authStore) DeleteUser(_ context.Context, userID int64) error {
	if s.user.ID != userID {
		return domain.ErrUnauthorized
	}
	s.session, s.deletionCode = nil, nil
	return nil
}

func (s *authStore) Redeem(_ context.Context, _ string, code, session []byte) error {
	if !bytes.Equal(s.code, code) {
		return domain.ErrInvalidCode
	}
	s.session = session
	s.code = nil
	return nil
}
func (s *authStore) SessionUser(_ context.Context, digest []byte) (domain.User, error) {
	if !bytes.Equal(s.session, digest) {
		return domain.User{}, domain.ErrUnauthorized
	}
	return s.user, s.err
}
func (s *authStore) RevokeSession(_ context.Context, digest []byte) error {
	if !bytes.Equal(s.session, digest) {
		return domain.ErrUnauthorized
	}
	if s.revokeErr != nil {
		return s.revokeErr
	}
	s.session = nil
	return nil
}
func (s *authStore) UpdateName(_ context.Context, id int64, name *string) (domain.User, error) {
	if id != s.user.ID {
		return domain.User{}, domain.ErrUnauthorized
	}
	s.user.Name = name
	return s.user, nil
}

func TestAuthContract(t *testing.T) {
	router := contractRouter(t)
	store := &authStore{user: domain.User{ID: 42, Email: "alex@example.com"}}
	mail := &inbox{}
	const origin = "https://fitlix.test"
	mux := http.NewServeMux()
	authhttp.Handler{Origin: origin, Auth: application.Auth{Store: store, Mailer: mail, Key: bytes.Repeat([]byte{9}, 32)}}.Register(mux)
	post := func(path, body, from string, status int) *httptest.ResponseRecorder {
		t.Helper()
		req := httptest.NewRequest("POST", "/api/v1/auth/"+path, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		if from != "" {
			req.Header.Set("Origin", from)
		}
		return checkContract(t, router, mux, req, status)
	}
	get := func(cookie *http.Cookie, status int) *httptest.ResponseRecorder {
		t.Helper()
		req := httptest.NewRequest("GET", "/api/v1/auth/session", nil)
		if cookie != nil {
			req.AddCookie(cookie)
		}
		w := checkContract(t, router, mux, req, status)
		if w.Header().Get("Set-Cookie") != "" {
			t.Fatal("checking a session must not change its cookie")
		}
		return w
	}
	const email = `{"email":"alex@example.com"}`
	get(nil, 401)
	post("codes", email, "", 403)
	post("sessions", email, origin+".bad.test", 403)
	post("codes", email+email, origin, 400)
	post("codes", `{"email":"invalid"}`, origin, 400)
	post("codes", `{"email":"alex@example.com","other":true}`, origin, 400)
	post("sessions", `{"email":"alex@example.com","code":123456}`, origin, 400)
	mail.err = errors.New("private credentials")
	w := post("codes", email, origin, 503)
	if strings.Contains(w.Body.String(), "private") {
		t.Fatal("mail details leaked")
	}
	mail.err = nil
	store.err = domain.RateLimit{RetryAfter: 37 * time.Second}
	if post("codes", email, origin, 429).Header().Get("Retry-After") != "37" {
		t.Fatal("wrong retry interval")
	}
	store.err = nil
	post("codes", email, origin, 204)
	if len(store.code) != 32 || mail.code == "" {
		t.Fatal("code was not sent and hashed")
	}
	login := `{"email":"alex@example.com","code":"` + mail.code + `"}`
	w = post("sessions", login, origin, 204)
	cookies := w.Result().Cookies()
	if len(cookies) != 1 || w.Body.Len() != 0 {
		t.Fatal("expected only a cookie")
	}
	c := cookies[0]
	if c.Name != "__Host-fitlix_session" || !c.Secure || !c.HttpOnly || c.SameSite != http.SameSiteLaxMode || c.Path != "/" || c.Domain != "" {
		t.Fatal("wrong session cookie attributes")
	}
	if c.MaxAge != 30*24*60*60 {
		t.Fatalf("session cookie Max-Age = %d, want 30 days", c.MaxAge)
	}
	post("sessions", login, origin, 401)
	var session struct {
		UserID, Email, CSRFToken string
		Name                     *string
	}
	if err := json.Unmarshal(get(c, 200).Body.Bytes(), &session); err != nil || session.UserID != "42" ||
		session.Email != store.user.Email || session.Name != nil || session.CSRFToken == "" || session.CSRFToken == c.Value {
		t.Fatal("unexpected session")
	}
	patch := func(cookie *http.Cookie, from, csrf, body string, status int) *httptest.ResponseRecorder {
		t.Helper()
		req := httptest.NewRequest("PATCH", "/api/v1/profile", strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		if cookie != nil {
			req.AddCookie(cookie)
		}
		if from != "" {
			req.Header.Set("Origin", from)
		}
		if csrf != "" {
			req.Header.Set("X-CSRF-Token", csrf)
		}
		return checkContract(t, router, mux, req, status)
	}
	csrf := session.CSRFToken
	const change = `{"name":"  Алексей  "}`
	patch(nil, origin, csrf, change, 401)
	patch(&http.Cookie{Name: c.Name, Value: "UNKNOWN"}, origin, csrf, change, 401)
	patch(c, "", csrf, change, 403)
	patch(c, origin+".bad.test", csrf, change, 403)
	patch(c, origin, "", change, 403)
	patch(c, origin, "invalid", change, 403)
	for _, body := range []string{`{}`, `null`, `{"name":0}`, `{"name":"A","email":"a@example.com"}`,
		`{"name":"A","userId":"43"}`, `{"name":"a\nb"}`, change + change, `{"name":"` + strings.Repeat("я", 81) + `"}`} {
		patch(c, origin, csrf, body, 400)
	}
	if store.user.Name != nil {
		t.Fatal("rejected update changed name")
	}
	w = patch(c, origin, csrf, change, 200)
	if !strings.Contains(w.Body.String(), `"name":"Алексей"`) || !strings.Contains(get(c, 200).Body.String(), `"name":"Алексей"`) {
		t.Fatal("missing saved name")
	}
	patch(c, origin, csrf, `{"name":null}`, 200)
	if store.user.Name != nil {
		t.Fatal("name was not cleared")
	}
	store.err = errors.New("offline")
	get(c, 503)
	patch(c, origin, csrf, change, 503)
	store.err = nil
	logout := func(cookie *http.Cookie, from string, status int, tokens ...string) {
		t.Helper()
		req := httptest.NewRequest("DELETE", "/api/v1/auth/session", nil)
		if cookie != nil {
			req.AddCookie(cookie)
		}
		if from != "" {
			req.Header.Set("Origin", from)
		}
		for _, token := range tokens {
			req.Header.Add("X-CSRF-Token", token)
		}
		w := checkContract(t, router, mux, req, status)
		if status != 204 && status != 401 {
			if w.Header().Get("Set-Cookie") != "" {
				t.Fatal("failed logout changed the session cookie")
			}
			return
		}
		if status == 204 && w.Body.Len() != 0 {
			t.Fatal("unexpected response body on logout")
		}
		cookies := w.Result().Cookies()
		if len(cookies) != 1 {
			t.Fatal("missing cookie reset")
		}
		reset := cookies[0]
		if reset.Name != c.Name || reset.Value != "" || reset.MaxAge >= 0 || !reset.Secure || !reset.HttpOnly ||
			reset.SameSite != c.SameSite || reset.Path != c.Path || reset.Domain != "" {
			t.Fatal("incorrect session cookie reset")
		}
	}
	logout(nil, origin, 401, csrf)
	logout(&http.Cookie{Name: c.Name, Value: "UNKNOWN"}, origin, 401, csrf)
	logout(c, "", 403, csrf)
	logout(c, origin+".bad.test", 403, csrf)
	logout(c, origin, 403)
	logout(c, origin, 403, "invalid")
	logout(c, origin, 403, csrf, csrf)
	store.revokeErr = errors.New("offline")
	logout(c, origin, 503, csrf)
	store.revokeErr = nil
	get(c, 200)
	logout(c, origin, 204, csrf)
	get(c, 401)
	patch(c, origin, csrf, change, 401)
	logout(c, origin, 401, csrf)
}

func TestAccountDeletionContract(t *testing.T) {
	const origin = "https://fitlix.test"
	const send = "/api/v1/account/deletion-codes"
	const confirm = "/api/v1/account/deletion"
	router := contractRouter(t)
	store := &authStore{user: domain.User{ID: 17, Email: "owner@example.com"}}
	mail := &inbox{}
	auth := application.Auth{Store: store, Deletions: store, Mailer: mail, Key: bytes.Repeat([]byte{9}, 32)}
	mux := http.NewServeMux()
	authhttp.Handler{Origin: origin, Auth: auth}.Register(mux)
	if err := auth.RequestCode(t.Context(), store.user.Email, netip.MustParseAddr("192.0.2.1")); err != nil {
		t.Fatal(err)
	}
	token, err := auth.Login(t.Context(), store.user.Email, mail.code)
	if err != nil {
		t.Fatal(err)
	}
	session, err := auth.Session(t.Context(), token)
	if err != nil {
		t.Fatal(err)
	}
	csrf := session.CSRFToken
	post := func(path, body, from, cookie string, status int, tokens ...string) *httptest.ResponseRecorder {
		t.Helper()
		req := httptest.NewRequest("POST", path, strings.NewReader(body))
		if body != "" {
			req.Header.Set("Content-Type", "application/json")
		}
		if cookie != "" {
			req.AddCookie(&http.Cookie{Name: "__Host-fitlix_session", Value: cookie})
		}
		req.Header.Set("Origin", from)
		for _, value := range tokens {
			req.Header.Add("X-CSRF-Token", value)
		}
		w := checkContract(t, router, mux, req, status)
		cookies := w.Result().Cookies()
		if status == 401 || (path == confirm && status == 204) {
			if len(cookies) != 1 || cookies[0].Name != "__Host-fitlix_session" || cookies[0].MaxAge >= 0 ||
				cookies[0].Value != "" || !cookies[0].Secure || !cookies[0].HttpOnly || cookies[0].Path != "/" ||
				cookies[0].SameSite != http.SameSiteLaxMode || cookies[0].Domain != "" {
				t.Fatal("expected session cookie reset")
			}
		} else if len(cookies) != 0 {
			t.Fatal("unexpected session cookie change")
		}
		return w
	}
	codeBody := func(code string) string { return `{"code":"` + code + `"}` }
	for path, body := range map[string]string{send: "", confirm: codeBody(mail.code)} {
		post(path, body, origin, "", 401, csrf)
		post(path, body, origin, "expired", 401, csrf)
		post(path, body, origin+".bad.test", token, 403, csrf)
		post(path, body, origin, token, 403)
		post(path, body, origin, token, 403, "invalid")
		post(path, body, origin, token, 403, csrf, csrf)
		store.err = errors.New("offline")
		post(path, body, origin, token, 503, csrf)
		store.err = nil
	}
	post(send, `{"email":"someone@example.com"}`, origin, token, 400, csrf)
	for _, body := range []string{`{}`, `{"code":123456}`, codeBody("12345"), codeBody("12345a"), `{"code":"012345","userId":"17"}`} {
		post(confirm, body, origin, token, 400, csrf)
	}
	post(confirm, codeBody(mail.code), origin, token, 422, csrf)
	store.err = domain.RateLimit{RetryAfter: 36 * time.Second}
	if post(send, "", origin, token, 429, csrf).Header().Get("Retry-After") != "36" {
		t.Fatal("missing retry interval")
	}
	store.err = nil
	mail.err = errors.New("offline")
	post(send, "", origin, token, 503, csrf)
	mail.err = nil
	if len(store.deletionCode) != 0 {
		t.Fatal("delivery failed but code was saved")
	}
	post(send, "", origin, token, 204, csrf)
	if len(store.deletionCode) != 32 || !domain.ValidCode.MatchString(mail.deletionCode) {
		t.Fatal("expected a separate deletion email and digest")
	}
	post(confirm, codeBody(wrongCode(mail.deletionCode)), origin, token, 422, csrf)
	// An identity store alone cannot authorize a partial deletion. The session
	// and code must remain usable with the complete transaction.
	incomplete := http.NewServeMux()
	authhttp.Handler{Origin: origin, Auth: application.Auth{Store: store, Key: auth.Key}}.Register(incomplete)
	req := httptest.NewRequest("POST", confirm, strings.NewReader(codeBody(mail.deletionCode)))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Origin", origin)
	req.Header.Set("X-CSRF-Token", csrf)
	req.AddCookie(&http.Cookie{Name: "__Host-fitlix_session", Value: token})
	checkContract(t, router, incomplete, req, http.StatusServiceUnavailable)
	post(confirm, codeBody(mail.deletionCode), origin, token, 204, csrf)
	post(confirm, codeBody(mail.deletionCode), origin, token, 401, csrf)
}
