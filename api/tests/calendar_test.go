package tests

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"net/http"
	"os"
	"slices"
	"testing"
	"time"

	"github.com/getkin/kin-openapi/openapi3filter"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/opusdvs/fitlix/api/internal/identity/adapters/postgres"
	"github.com/opusdvs/fitlix/api/internal/identity/application"
	workoutpg "github.com/opusdvs/fitlix/api/internal/workouts/adapters/postgres"
	"github.com/opusdvs/fitlix/api/internal/workouts/domain"
)

func (s *workoutStore) CalendarDays(context.Context, int64, time.Time, time.Time) ([]domain.CalendarDay, error) {
	return nil, s.err
}

type calendarResponse struct {
	Month                        string
	CompletedCount, PlannedCount int
	Days                         []dayCounts
}

type dayCounts struct {
	Date                         string
	CompletedCount, PlannedCount int
}

func calendarRequest(token, query string) *http.Request {
	req := workoutRequest(token, "", "")
	req.URL.Path = "/api/v1/workouts/calendar"
	req.URL.RawQuery = query
	return req
}

func TestWorkoutCalendarContract(t *testing.T) {
	router := contractRouter(t)
	digest := sha256.Sum256([]byte("valid"))
	auth := application.Auth{Store: &authStore{session: digest[:]}}
	store := &workoutStore{}
	handler := workoutHandler(auth, store)
	const query = "month=2026-12"
	checkContract(t, router, handler, calendarRequest("expired", query), 401)
	for _, invalid := range []string{"", "month=2026-1", "month=2026-13", "month=0000-01", "month=2026-12-01"} {
		req := calendarRequest("valid", invalid)
		if openapi3filter.ValidateRequest(t.Context(), contractInput(t, router, req)) == nil {
			t.Errorf("OpenAPI accepts invalid month query %q", invalid)
		}
		checkContract(t, router, handler, req, 400)
	}
	checkContract(t, router, handler, calendarRequest("valid", query+"&month=2027-01"), 400)
	checkContract(t, router, handler, calendarRequest("valid", "month=0001-01"), 200)
	checkContract(t, router, handler, calendarRequest("valid", "month=9999-12"), 200)
	w := checkContract(t, router, handler, calendarRequest("valid", query), 200)
	var empty calendarResponse
	if err := json.Unmarshal(w.Body.Bytes(), &empty); err != nil || empty.Month != "2026-12" ||
		empty.CompletedCount != 0 || empty.PlannedCount != 0 || empty.Days == nil || len(empty.Days) != 0 {
		t.Fatal(w.Body.String(), err)
	}
	store.err = errors.New("offline")
	checkContract(t, router, handler, calendarRequest("valid", query), 503)
}

func TestCalendarPostgres(t *testing.T) {
	if os.Getenv("FITLIX_TEST_POSTGRES") != "1" {
		t.Skip("requires temporary database")
	}
	ctx := t.Context()
	db, err := pgxpool.New(ctx, "")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	digest := sha256.Sum256([]byte("calendar"))
	if _, err := db.Exec(ctx, `
		INSERT INTO identity.sessions(digest,user_id,expires_at)
		SELECT $1,id,now()+interval '1 hour' FROM identity.users WHERE email='calendar@example.com'`, digest[:]); err != nil {
		t.Fatal(err)
	}
	auth := application.Auth{Store: postgres.Store{DB: db}}
	handler := workoutHandler(auth, workoutpg.Store{DB: db})
	router := contractRouter(t)
	check := func(month string, completed, planned int, days ...dayCounts) {
		t.Helper()
		w := checkContract(t, router, handler, calendarRequest("calendar", "month="+month), 200)
		var got calendarResponse
		if err := json.Unmarshal(w.Body.Bytes(), &got); err != nil || got.Month != month ||
			got.CompletedCount != completed || got.PlannedCount != planned || !slices.Equal(got.Days, days) {
			t.Fatalf("unexpected calendar for %s: %s (%v)", month, w.Body, err)
		}
	}
	check("2024-01", 0, 0)
	check("2024-02", 3, 3, dayCounts{"2024-02-01", 1, 0}, dayCounts{"2024-02-12", 0, 1}, dayCounts{"2024-02-29", 2, 2})
	check("2024-03", 0, 1, dayCounts{"2024-03-01", 0, 1})
	check("2024-12", 1, 0, dayCounts{"2024-12-31", 1, 0})
	check("2025-01", 0, 1, dayCounts{"2025-01-01", 0, 1})
}
