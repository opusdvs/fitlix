package tests

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	authhttp "github.com/opusdvs/fitlix/api/internal/identity/adapters/http"
	"github.com/opusdvs/fitlix/api/internal/identity/adapters/postgres"
	"github.com/opusdvs/fitlix/api/internal/identity/application"
	workouthttp "github.com/opusdvs/fitlix/api/internal/workouts/adapters/http"
	workoutpg "github.com/opusdvs/fitlix/api/internal/workouts/adapters/postgres"
	workoutapp "github.com/opusdvs/fitlix/api/internal/workouts/application"
	"github.com/opusdvs/fitlix/api/internal/workouts/domain"
)

const workoutOrigin = "https://fitlix.test"

func workoutHandler(auth application.Auth, store workoutapp.Store) http.Handler {
	identity := authhttp.Handler{Origin: workoutOrigin, Auth: auth}
	handler := workouthttp.Handler{Workouts: workoutapp.Workouts{Store: store}}
	mux := http.NewServeMux()
	mux.HandleFunc("POST /api/v1/workouts", identity.RequireSession(handler.Start))
	mux.HandleFunc("GET /api/v1/workouts/calendar", identity.RequireSession(handler.Calendar))
	mux.HandleFunc("GET /api/v1/workouts/active", identity.RequireSession(handler.Active))
	return mux
}

type workoutStore struct {
	active domain.ActiveWorkout
	err    error
}

func (s *workoutStore) Active(context.Context, int64) (domain.ActiveWorkout, bool, error) {
	return s.active, s.active.ID != 0, s.err
}

func (s *workoutStore) Start(_ context.Context, _ int64, start time.Time) (domain.ActiveWorkout, bool, error) {
	if s.active.ID != 0 || s.err != nil {
		return s.active, false, s.err
	}
	s.active = domain.ActiveWorkout{ID: 9007199254740993, Date: start.Format(time.DateOnly), StartedAt: start}
	return s.active, true, nil
}

func workoutRequest(token, csrf, body string) *http.Request {
	req := httptest.NewRequest("GET", "/api/v1/workouts/active", nil)
	if body != "" {
		req = httptest.NewRequest("POST", "/api/v1/workouts", strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Origin", workoutOrigin)
		req.Header.Set("X-CSRF-Token", csrf)
	}
	req.AddCookie(&http.Cookie{Name: "__Host-fitlix_session", Value: token})
	return req
}

func TestWorkoutsContract(t *testing.T) {
	router := contractRouter(t)
	digest := sha256.Sum256([]byte("valid"))
	auth := application.Auth{Store: &authStore{session: digest[:]}}
	session, err := auth.Session(t.Context(), "valid")
	if err != nil {
		t.Fatal(err)
	}
	store := &workoutStore{}
	handler := workoutHandler(auth, store)
	check := func(req *http.Request, status int) string {
		t.Helper()
		return checkContract(t, router, handler, req, status).Body.String()
	}
	request := func(body string, status int) string {
		t.Helper()
		return check(workoutRequest("valid", session.CSRFToken, body), status)
	}
	const start = `{"utcOffsetMinutes":180}`
	check(workoutRequest("expired", "", ""), 401)
	check(workoutRequest("expired", "", start), 401)
	check(workoutRequest("valid", "wrong", start), 403)
	foreign := workoutRequest("valid", session.CSRFToken, start)
	foreign.Header.Set("Origin", "https://other.test")
	check(foreign, 403)
	for _, invalid := range []string{
		`{}`, `null`, `{"utcOffsetMinutes":null}`, `{"utcOffsetMinutes":-721}`,
		`{"utcOffsetMinutes":841}`, `{"utcOffsetMinutes":0.5}`, `{"utcOffsetMinutes":180,"ownerId":2}`,
		`{"UTCOffsetMinutes":180}`, `{"utcOffsetMinutes":0,"date":"2026-01-01"}`,
	} {
		request(invalid, 400)
	}
	request("", 204)
	store.err = errors.New("offline")
	request("", 503)
	request(start, 503)
	store.err = nil
	first := request(start, 201)
	if !strings.Contains(first, `"id":"9007199254740993"`) || !strings.Contains(first, `+03:00"`) {
		t.Fatal("wrong ID or local time", first)
	}
	if request(`{"utcOffsetMinutes":0}`, 200) != first || request("", 200) != first {
		t.Fatal("reopening changed the workout")
	}
}

func TestWorkoutsPostgres(t *testing.T) {
	if os.Getenv("FITLIX_TEST_POSTGRES") != "1" {
		t.Skip("requires temporary database")
	}
	ctx := t.Context()
	db, err := pgxpool.New(ctx, "")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	auth := application.Auth{Store: postgres.Store{DB: db}}
	handler := workoutHandler(auth, workoutpg.Store{DB: db})
	router := contractRouter(t)
	user := func(email string) int64 {
		t.Helper()
		var id int64
		if err := db.QueryRow(ctx, "INSERT INTO identity.users(email) VALUES ($1) RETURNING id", email).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	owner, other := user("workout-a@example.com"), user("workout-b@example.com")
	defer db.Exec(ctx, "DELETE FROM identity.users WHERE id IN ($1,$2)", owner, other)
	login := func(id int64, token string) string {
		t.Helper()
		digest := sha256.Sum256([]byte(token))
		if _, err := db.Exec(ctx, "INSERT INTO identity.sessions(digest,user_id,expires_at) VALUES ($1,$2,now()+interval '1 hour')", digest[:], id); err != nil {
			t.Fatal(err)
		}
		session, err := auth.Session(ctx, token)
		if err != nil {
			t.Fatal(err)
		}
		return session.CSRFToken
	}
	phone, desktop := login(owner, "phone"), login(owner, "desktop")
	foreign := login(other, "other")
	active := func(token string, status int) string {
		t.Helper()
		return checkContract(t, router, handler, workoutRequest(token, "", ""), status).Body.String()
	}
	active("phone", 204)
	checkContract(t, router, handler, workoutRequest("phone", foreign, `{"utcOffsetMinutes":0}`), 403)

	ready := make(chan struct{})
	responses := make(chan *httptest.ResponseRecorder, 2)
	for _, req := range []*http.Request{
		workoutRequest("phone", phone, `{"utcOffsetMinutes":840}`),
		workoutRequest("desktop", desktop, `{"utcOffsetMinutes":-720}`),
	} {
		go func() {
			w := httptest.NewRecorder()
			<-ready
			handler.ServeHTTP(w, req)
			responses <- w
		}()
	}
	close(ready)
	first, second := <-responses, <-responses
	if first.Code == 200 {
		first, second = second, first
	}
	if first.Code != 201 || second.Code != 200 || first.Body.String() != second.Body.String() {
		t.Fatalf("concurrent starts returned %d %s and %d %s", first.Code, first.Body, second.Code, second.Body)
	}
	var workout struct {
		Date      string
		StartedAt time.Time
	}
	if err := json.Unmarshal(first.Body.Bytes(), &workout); err != nil {
		t.Fatal(err)
	}
	_, offset := workout.StartedAt.Zone()
	if (offset != 14*3600 && offset != -12*3600) || workout.StartedAt.Format(time.DateOnly) != workout.Date {
		t.Fatal("wrong original time or date", first.Body)
	}
	if active("phone", 200) != first.Body.String() || active("desktop", 200) != first.Body.String() {
		t.Fatal("concurrent starts did not persist the same workout")
	}
	var count int
	if err := db.QueryRow(ctx, "SELECT count(*) FROM workouts.workouts WHERE owner_id=$1", owner).Scan(&count); err != nil || count != 1 {
		t.Fatalf("expected one workout, got %d: %v", count, err)
	}
	active("other", 204)
	checkContract(t, router, handler, workoutRequest("other", foreign, `{"utcOffsetMinutes":0}`), 201)
	if active("other", 200) == first.Body.String() || active("phone", 200) != first.Body.String() {
		t.Fatal("accounts share workouts")
	}
}
