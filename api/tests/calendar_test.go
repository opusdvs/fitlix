package tests

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"net/http"
	"os"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/getkin/kin-openapi/openapi3filter"
	"github.com/jackc/pgx/v5/pgxpool"
	exercisepg "github.com/opusdvs/fitlix/api/internal/exercises/adapters/postgres"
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
	handler := workoutHandler(auth, workoutpg.Store{DB: db, Catalog: exercisepg.WorkoutCatalog{}})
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

	// The migration fixture has two plans and two completed workouts on the same local date.
	var ids []int64
	if err := db.QueryRow(ctx, `
		SELECT array_agg(id ORDER BY status DESC, id) FROM workouts.workouts
		WHERE owner_id=(SELECT id FROM identity.users WHERE email='calendar@example.com')
		AND workout_date='2024-02-29'`).Scan(&ids); err != nil || len(ids) != 4 {
		t.Fatal(ids, err)
	}
	if _, err := db.Exec(ctx, `UPDATE workouts.workouts SET name='План', notes='Спокойный темп' WHERE id=$1`, ids[0]); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(ctx, `
		INSERT INTO workouts.workout_exercises(workout_id, id, exercise_id, position)
		SELECT data.workout, gen_random_uuid(), e.id, data.pos FROM (VALUES
			($1::bigint, 3, 'Бег'), ($1, 2, 'Приседания'), ($1, 1, 'Бег'),
			($2::bigint, 1, 'Приседания'), ($2, 2, 'Приседания'), ($2, 3, 'Бег'), ($2, 4, 'Ходьба'),
			($3::bigint, 1, 'Бег'), ($3, 2, 'Ходьба')
		) AS data(workout, pos, name) JOIN exercises.exercises e ON e.name=data.name`, ids[0], ids[2], ids[3]); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(ctx, `
		INSERT INTO workouts.workout_sets(workout_id, block_id, id, position, reps, completed)
		SELECT workout_id, id, gen_random_uuid(), n, 8, position=1 AND n<3
		FROM workouts.workout_exercises CROSS JOIN generate_series(1,3) n
		WHERE workout_id=$1 AND position<=2`, ids[2]); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(ctx, `
		INSERT INTO workouts.workout_cardio_results(workout_id, block_id, duration_minutes, distance_meters, completed)
		SELECT workout_id, id, 10, CASE WHEN workout_id=$2 THEN 1750 END, position<>4
		FROM workouts.workout_exercises WHERE (workout_id=$1 AND position>2) OR workout_id=$2`, ids[2], ids[3]); err != nil {
		t.Fatal(err)
	}
	w := checkContract(t, router, handler, calendarRequest("calendar", "month=2024-02"), 200)
	var month struct {
		Days []struct {
			Workouts []struct {
				ID, Status, Name, Notes string
				Exercises               []string
				Result                  struct {
					ExerciseCount, SetCount, DurationMinutes int
					DistanceMeters                           *int
				}
			}
		}
	}
	if err := json.Unmarshal(w.Body.Bytes(), &month); err != nil || len(month.Days) != 3 || len(month.Days[2].Workouts) != 4 {
		t.Fatal(w.Body.String(), err)
	}
	items := month.Days[2].Workouts
	for i, item := range items {
		if item.ID != strconv.FormatInt(ids[i], 10) || (item.Status == "planned") != (i < 2) {
			t.Fatal("wrong record or order", items)
		}
	}
	if items[0].Name != "План" || items[0].Notes != "Спокойный темп" ||
		!slices.Equal(items[0].Exercises, []string{"Бег", "Приседания", "Бег"}) || len(items[1].Exercises) != 0 {
		t.Fatal("wrong plan composition", items)
	}
	mixed, cardio := items[2].Result, items[3].Result
	if mixed.ExerciseCount != 2 || mixed.SetCount != 2 || mixed.DurationMinutes != 10 || mixed.DistanceMeters != nil ||
		cardio.ExerciseCount != 2 || cardio.SetCount != 0 || cardio.DurationMinutes != 20 ||
		cardio.DistanceMeters == nil || *cardio.DistanceMeters != 3500 {
		t.Fatal("wrong completed results", items)
	}

	session, err := auth.Session(ctx, "calendar")
	if err != nil {
		t.Fatal(err)
	}
	csrf := session.CSRFToken
	checkContract(t, router, handler, deletePlanRequest("calendar", csrf, items[2].ID, "1"), 404)
	checkContract(t, router, handler, updatePlanRequest("calendar", csrf, items[2].ID, editBody), 404)
	checkContract(t, router, handler, deletePlanRequest("calendar", csrf, items[0].ID, "1"), 204)
	check("2024-02", 3, 2, dayCounts{"2024-02-01", 1, 0}, dayCounts{"2024-02-12", 0, 1}, dayCounts{"2024-02-29", 2, 1})
	// Moving one of two completed workouts keeps the dot. Moving the last
	// leaves the remaining plan and its ring on the original day.
	const moveCardio = `{"version":1,"date":"2024-03-01","utcOffsetMinutes":0,"name":"Бег","notes":"","exercises":[
		{"position":1,"cardio":{"durationMinutes":22,"distanceMeters":3000}},
		{"position":2,"cardio":{"durationMinutes":8,"distanceMeters":null}}]}`
	checkContract(t, router, handler, editSummaryRequest("calendar", csrf, items[1].ID, moveCardio), 404)
	checkContract(t, router, handler, editSummaryRequest("calendar", csrf, items[3].ID, moveCardio), 200)
	check("2024-02", 2, 2, dayCounts{"2024-02-01", 1, 0}, dayCounts{"2024-02-12", 0, 1}, dayCounts{"2024-02-29", 1, 1})
	check("2024-03", 1, 1, dayCounts{"2024-03-01", 1, 1})
	w = checkContract(t, router, handler, calendarRequest("calendar", "month=2024-03"), 200)
	if err := json.Unmarshal(w.Body.Bytes(), &month); err != nil || len(month.Days[0].Workouts) != 2 {
		t.Fatal(w.Body, err)
	}
	moved := month.Days[0].Workouts[1]
	if moved.Name != "Бег" || moved.Result.DurationMinutes != 30 || moved.Result.DistanceMeters == nil || *moved.Result.DistanceMeters != 3000 {
		t.Fatal("stale calendar result", moved)
	}
	const moveMixed = `{"version":1,"date":"2024-02-12","utcOffsetMinutes":0,"name":"","notes":"","exercises":[
		{"position":1,"sets":[{"number":1,"weightGrams":null,"reps":8},{"number":2,"weightGrams":null,"reps":9}]},
		{"position":3,"cardio":{"durationMinutes":10,"distanceMeters":null}}]}`
	// The temporary database rejects this duration at the final UPDATE.
	failed := strings.Replace(moveMixed, `"durationMinutes":10`, `"durationMinutes":2147483647`, 1)
	before := checkContract(t, router, handler, summaryRequest("calendar", items[2].ID), 200)
	checkContract(t, router, handler, editSummaryRequest("calendar", csrf, items[2].ID, failed), 503)
	after := checkContract(t, router, handler, summaryRequest("calendar", items[2].ID), 200)
	if after.Body.String() != before.Body.String() {
		t.Fatal("partial edit after cardio update failed", after.Body)
	}
	checkContract(t, router, handler, editSummaryRequest("calendar", csrf, items[2].ID, moveMixed), 200)
	check("2024-02", 2, 2, dayCounts{"2024-02-01", 1, 0}, dayCounts{"2024-02-12", 1, 1}, dayCounts{"2024-02-29", 0, 1})
	checkContract(t, router, handler, updatePlanRequest("calendar", csrf, items[1].ID, editBody), 200)
	check("2024-02", 2, 1, dayCounts{"2024-02-01", 1, 0}, dayCounts{"2024-02-12", 1, 1})
	check("2097-01", 0, 1, dayCounts{"2097-01-01", 0, 1})

	// Deleting the moved records removes only the completed marks, leaving both plans.
	checkContract(t, router, handler, deleteSummaryRequest("calendar", csrf, items[2].ID, "2"), 204)
	check("2024-02", 1, 1, dayCounts{"2024-02-01", 1, 0}, dayCounts{"2024-02-12", 0, 1})
	checkContract(t, router, handler, deleteSummaryRequest("calendar", csrf, items[3].ID, "2"), 204)
	check("2024-03", 0, 1, dayCounts{"2024-03-01", 0, 1})
}
