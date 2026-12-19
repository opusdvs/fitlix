package tests

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
	authhttp "github.com/opusdvs/fitlix/api/internal/identity/adapters/http"
	"github.com/opusdvs/fitlix/api/internal/identity/adapters/postgres"
	"github.com/opusdvs/fitlix/api/internal/identity/application"
)

// Exercise the actual cookie, CSRF and SQL ownership checks together.
func TestIsolationPostgres(t *testing.T) {
	if os.Getenv("FITLIX_TEST_POSTGRES") != "1" {
		t.Skip("requires temporary database")
	}
	db, err := pgxpool.New(t.Context(), "")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	const (
		origin  = "https://fitlix.test"
		session = "/api/v1/auth/session"
		profile = "/api/v1/profile"
		send    = "/api/v1/account/deletion-codes"
		confirm = "/api/v1/account/deletion"
	)
	mail := &inbox{}
	auth := application.Auth{Store: postgres.Store{DB: db}, Mailer: mail, Key: bytes.Repeat([]byte{7}, 32)}
	mux := http.NewServeMux()
	authhttp.Handler{Origin: origin, Auth: auth}.Register(mux)
	router := contractRouter(t)
	request := func(method, path string, cookie *http.Cookie, csrf, body string, status int) *httptest.ResponseRecorder {
		t.Helper()
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		req.Header.Set("Origin", origin)
		if cookie != nil {
			req.AddCookie(cookie)
		}
		if csrf != "" {
			req.Header.Set("X-CSRF-Token", csrf)
		}
		if body != "" {
			req.Header.Set("Content-Type", "application/json")
		}
		w := checkContract(t, router, mux, req, status)
		if status == 403 && w.Header().Get("Set-Cookie") != "" {
			t.Fatal("forbidden request changed the browser session")
		}
		return w
	}

	type account struct {
		UserID, Email, Name, CSRFToken string
	}
	read := func(cookie *http.Cookie) account {
		t.Helper()
		var result account
		response := request("GET", session, cookie, "", "", 200)
		if err := json.Unmarshal(response.Body.Bytes(), &result); err != nil {
			t.Fatal(err)
		}
		return result
	}
	login := func(email, name string) (*http.Cookie, account) {
		t.Helper()
		request("POST", "/api/v1/auth/codes", nil, "", `{"email":"`+email+`"}`, 204)
		w := request("POST", "/api/v1/auth/sessions", nil, "", `{"email":"`+email+`","code":"`+mail.code+`"}`, 204)
		cookie := w.Result().Cookies()[0]
		user := read(cookie)
		if user.Email != email || user.Name != "" {
			t.Fatal("unexpected initial profile")
		}
		request("PATCH", profile, cookie, user.CSRFToken, `{"name":"`+name+`"}`, 200)
		user.Name = name
		return cookie, user
	}

	const first, second = "isolation-a@example.com", "isolation-b@example.com"
	defer func() {
		for _, query := range []string{
			"DELETE FROM identity.users WHERE email IN ($1,$2)",
			"DELETE FROM identity.code_requests WHERE email IN ($1,$2)",
			"DELETE FROM identity.login_codes WHERE email IN ($1,$2)",
		} {
			if _, err := db.Exec(t.Context(), query, first, second); err != nil {
				t.Error(err)
			}
		}
	}()
	a, alice := login(first, "Алиса")
	b, boris := login(second, "Борис")
	if alice.UserID == boris.UserID || alice.CSRFToken == boris.CSRFToken {
		t.Fatal("accounts share an identity or CSRF token")
	}
	request("PATCH", profile, b, boris.CSRFToken, `{"name":"X","userId":"`+alice.UserID+`"}`, 400)
	request("PATCH", profile, b, boris.CSRFToken, `{"name":"X","email":"`+first+`"}`, 400)
	request("PATCH", profile, b, alice.CSRFToken, `{"name":"X"}`, 403)
	request("DELETE", session, b, alice.CSRFToken, "", 403)
	request("POST", send, b, alice.CSRFToken, "", 403)
	if mail.deletionCode != "" {
		t.Fatal("forbidden request sent a deletion code")
	}
	request("POST", send, a, alice.CSRFToken, "", 204)
	code := `{"code":"` + mail.deletionCode + `"}`
	request("POST", confirm, a, boris.CSRFToken, code, 403)
	request("POST", confirm, b, boris.CSRFToken, code, 422)
	if read(a) != alice || read(b) != boris {
		t.Fatal("a rejected request changed a profile or session")
	}

	request("POST", confirm, a, alice.CSRFToken, code, 204)
	request("GET", session, a, "", "", 401)
	if read(b) != boris {
		t.Fatal("deletion affected another account")
	}
}
