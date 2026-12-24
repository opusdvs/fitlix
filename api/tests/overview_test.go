package tests

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"net/http"
	"os"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	exercisepg "github.com/opusdvs/fitlix/api/internal/exercises/adapters/postgres"
	"github.com/opusdvs/fitlix/api/internal/identity/adapters/postgres"
	"github.com/opusdvs/fitlix/api/internal/identity/application"
	workoutpg "github.com/opusdvs/fitlix/api/internal/workouts/adapters/postgres"
	"github.com/opusdvs/fitlix/api/internal/workouts/domain"
)

func (s *workoutStore) Overview(context.Context, int64, time.Time) (domain.Overview, error) {
	return domain.Overview{}, s.err
}

func overviewRequest(token, query string) *http.Request {
	req := workoutRequest(token, "", "")
	req.URL.Path = "/api/v1/workouts/overview"
	req.URL.RawQuery = query
	return req
}

type overviewResponse struct {
	Date             string
	HasActiveWorkout bool
	ActiveWorkout    *overviewActive
	PlannedCount     int
	Plans            []overviewPlan
	LastCompletedID  *string
	LastCompleted    *overviewCompleted
	Week             overviewWeek
}

type overviewActive struct {
	ID        string
	Version   int
	Date      string
	Name      string
	Exercises []domain.OverviewProgress
}

type overviewCompleted struct {
	ID        string
	Version   int
	Date      string
	Name      string
	Exercises []domain.OverviewResult
}

type overviewPlan struct {
	ID        string
	Version   int
	Name      string
	Exercises []domain.OverviewExercise
}

type overviewWeek struct {
	CompletedCount int
	PlannedCount   int
	Days           []dayCounts
}

func TestWorkoutOverviewContract(t *testing.T) {
	router := contractRouter(t)
	digest := sha256.Sum256([]byte("valid"))
	auth := application.Auth{Store: &authStore{session: digest[:]}}
	store := &workoutStore{}
	handler := workoutHandler(auth, store)
	const query = "date=2024-02-29"
	w := checkContract(t, router, handler, overviewRequest("valid", query), 200)
	var got overviewResponse
	want := overviewResponse{Date: "2024-02-29", Plans: []overviewPlan{}, Week: overviewWeek{Days: []dayCounts{}}}
	if err := json.Unmarshal(w.Body.Bytes(), &got); err != nil || !reflect.DeepEqual(got, want) {
		t.Fatal(w.Body.String(), err)
	}
	for _, invalid := range []string{"", "date=", "date=0000-01-01", "date=2024-2-29", "date=2025-02-29", query + "&" + query} {
		checkContract(t, router, handler, overviewRequest("valid", invalid), 400)
	}
	checkContract(t, router, handler, overviewRequest("expired", query), 401)
	store.err = errors.New("offline")
	checkContract(t, router, handler, overviewRequest("valid", query), 503)
}

func TestOverviewPostgres(t *testing.T) {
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
	handler := workoutHandler(auth, workoutpg.Store{DB: db, Catalog: exercisepg.WorkoutCatalog{}})
	router := contractRouter(t)
	const token = "overview"
	owner, csrf := loginWorkoutUser(t, db, auth, token)
	other, _ := loginWorkoutUser(t, db, auth, "overview-other")
	defer db.Exec(ctx, "DELETE FROM identity.users WHERE id IN ($1,$2)", owner, other)
	empty := overviewWeek{Days: []dayCounts{}}
	check := func(session, date string, active *overviewActive, count int, last *overviewCompleted, week overviewWeek, plans ...overviewPlan) {
		t.Helper()
		w := checkContract(t, router, handler, overviewRequest(session, "date="+date), 200)
		var got overviewResponse
		var lastID *string
		if last != nil {
			lastID = &last.ID
		}
		want := overviewResponse{date, active != nil, active, count, append([]overviewPlan{}, plans...), lastID, last, week}
		if err := json.Unmarshal(w.Body.Bytes(), &got); err != nil || !reflect.DeepEqual(got, want) {
			t.Fatalf("unexpected overview for %s: %s (%v)", session, w.Body, err)
		}
	}
	finish := func(date string, blocks ...string) string {
		t.Helper()
		req := workoutRequest(token, csrf, `{"utcOffsetMinutes":0,"date":"`+date+`"}`)
		var workout struct{ ID string }
		if err := json.Unmarshal(checkContract(t, router, handler, req, 201).Body.Bytes(), &workout); err != nil {
			t.Fatal(err)
		}
		body := `{"version":1,"exercises":[` + strings.Join(blocks, ",") + `]}`
		checkContract(t, router, handler, exerciseListRequest(token, csrf, workout.ID, body), 200)
		checkContract(t, router, handler, completionRequest(token, csrf, workout.ID, `{"version":2}`), 200)
		return workout.ID
	}
	squat := domain.OverviewExercise{Name: "Приседания", SetCount: 1}
	first := &overviewCompleted{
		ID: finish("2020-02-29", withSets(blockB, completedSet)), Version: 3, Date: "2020-02-29",
		Exercises: []domain.OverviewResult{{Position: 1, OverviewExercise: squat, Sets: []domain.SetResult{{Number: 1, Reps: 10}}}},
	}
	const run = `{"durationMinutes":20,"distanceMeters":3125,"completed":true}`
	skipped := strings.Replace(cardioBlock, "000003", "000004", 1)
	second := &overviewCompleted{
		ID: finish("2020-02-29", withSets(blockB, fullSet, completedSet),
			withCardio(skipped, strings.Replace(run, "true", "false", 1)),
			withCardio(cardioBlock, run), withSets(blockA, strings.Replace(fullSet, "false", "true", 1), completedSet)),
		Version: 3, Date: "2020-02-29",
		Exercises: []domain.OverviewResult{
			{Position: 1, OverviewExercise: squat, Sets: []domain.SetResult{{Number: 2, Reps: 10}}},
			{Position: 3, OverviewExercise: domain.OverviewExercise{Name: "Бег", DurationMinutes: new(int32(20)), DistanceMeters: new(int32(3125))}, Sets: []domain.SetResult{}},
			{Position: 4, OverviewExercise: domain.OverviewExercise{Name: "Приседания", SetCount: 2}, Sets: []domain.SetResult{
				{Number: 1, WeightGrams: new(int32(62750)), Reps: 8}, {Number: 2, Reps: 10},
			}},
		},
	}
	finish("2020-02-28", withSets(blockA, completedSet))
	check(token, "2024-12-31", nil, 0, second, empty)
	check(token, "2020-03-01", nil, 0, second, overviewWeek{3, 0, []dayCounts{
		{"2020-02-28", 1, 0}, {"2020-02-29", 2, 0},
	}})
	checkContract(t, router, handler, deleteSummaryRequest(token, csrf, second.ID, "3"), 204)
	check(token, "2020-02-29", nil, 0, first, overviewWeek{2, 0, []dayCounts{
		{"2020-02-28", 1, 0}, {"2020-02-29", 1, 0},
	}})

	emptyPlans := map[string]overviewPlan{}
	for _, date := range []string{"2024-12-29", "2024-12-30", "2025-01-05", "2025-01-06", "2024-12-31"} {
		var id string
		if err := db.QueryRow(ctx, `INSERT INTO workouts.plans(owner_id, plan_request_id, workout_date)
			VALUES ($1, gen_random_uuid(), $2) RETURNING id::text`, owner, date).Scan(&id); err != nil {
			t.Fatal(err)
		}
		emptyPlans[date] = overviewPlan{ID: id, Version: 1, Exercises: []domain.OverviewExercise{}}
	}
	input := planWith(withSets(blockB, setGoal, emptyGoal), withCardio(cardioBlock, strings.Replace(cardioGoal, "null", "20", 1)), withSets(blockA))
	req := planRequest(token, csrf, strings.Replace(input, `"exercises":`, `"name":"Утро","exercises":`, 1))
	var created struct{ ID string }
	if err := json.Unmarshal(checkContract(t, router, handler, req, 201).Body.Bytes(), &created); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(ctx, "UPDATE workouts.workouts SET workout_date='2024-12-31' WHERE id=$1", created.ID); err != nil {
		t.Fatal(err)
	}
	mixed := overviewPlan{ID: created.ID, Version: 1, Name: "Утро", Exercises: []domain.OverviewExercise{
		{Name: "Приседания", SetCount: 2},
		{Name: "Бег", DurationMinutes: new(int32(20)), DistanceMeters: new(int32(5000))},
		{Name: "Приседания"},
	}}
	const move = `{"version":3,"utcOffsetMinutes":0,"date":"2024-12-31","name":"Вечер","notes":"",
		"exercises":[{"position":1,"sets":[{"number":1,"weightGrams":null,"reps":10}]}]}`
	checkContract(t, router, handler, editSummaryRequest(token, csrf, first.ID, move), 200)
	first.Date, first.Version, first.Name = "2024-12-31", 4, "Вечер"
	check(token, "2020-03-01", nil, 0, first, overviewWeek{1, 0, []dayCounts{{"2020-02-28", 1, 0}}})
	week := overviewWeek{1, 4, []dayCounts{
		{"2024-12-30", 0, 1}, {"2024-12-31", 1, 2}, {"2025-01-05", 0, 1},
	}}
	check(token, "2024-12-30", nil, 1, first, week, emptyPlans["2024-12-30"])
	check(token, "2024-12-31", nil, 2, first, week, emptyPlans["2024-12-31"], mixed)
	check(token, "2025-01-05", nil, 1, first, week, emptyPlans["2025-01-05"])
	check("overview-other", "2024-12-31", nil, 0, nil, empty)

	// Both months include a plan just outside the week of December 30 through January 5.
	checkMonth := func(want calendarResponse) {
		t.Helper()
		w := checkContract(t, router, handler, calendarRequest(token, "month="+want.Month), 200)
		var got calendarResponse
		if err := json.Unmarshal(w.Body.Bytes(), &got); err != nil || !reflect.DeepEqual(got, want) {
			t.Fatalf("calendar: got %+v, want %+v (%v)", got, want, err)
		}
	}
	december := calendarResponse{"2024-12", 1, 4, []dayCounts{
		{"2024-12-29", 0, 1}, {"2024-12-30", 0, 1}, {"2024-12-31", 1, 2},
	}}
	january := calendarResponse{"2025-01", 0, 2, []dayCounts{{"2025-01-05", 0, 1}, {"2025-01-06", 0, 1}}}
	checkMonth(december)
	checkMonth(january)

	// Moving the second workout across New Year preserves the weekly totals.
	extra := finish("2024-12-31", withSets(blockB, completedSet))
	last := &overviewCompleted{ID: extra, Version: 3, Date: "2024-12-31", Exercises: first.Exercises}
	checkMonth(calendarResponse{"2024-12", 2, 4, []dayCounts{
		{"2024-12-29", 0, 1}, {"2024-12-30", 0, 1}, {"2024-12-31", 2, 2},
	}})
	check(token, "2025-01-01", nil, 0, last, overviewWeek{2, 4, []dayCounts{
		{"2024-12-30", 0, 1}, {"2024-12-31", 2, 2}, {"2025-01-05", 0, 1},
	}})
	toJanuary := strings.Replace(move, "2024-12-31", "2025-01-01", 1)
	checkContract(t, router, handler, editSummaryRequest(token, csrf, extra, toJanuary), 200)
	last.Date, last.Version, last.Name = "2025-01-01", 4, "Вечер"
	checkMonth(december)
	checkMonth(calendarResponse{"2025-01", 1, 2, []dayCounts{
		{"2025-01-01", 1, 0}, {"2025-01-05", 0, 1}, {"2025-01-06", 0, 1},
	}})
	check(token, "2024-12-31", nil, 2, last, overviewWeek{2, 4, []dayCounts{
		{"2024-12-30", 0, 1}, {"2024-12-31", 1, 2}, {"2025-01-01", 1, 0}, {"2025-01-05", 0, 1},
	}}, emptyPlans["2024-12-31"], mixed)
	checkContract(t, router, handler, deleteSummaryRequest(token, csrf, extra, "4"), 204)
	checkMonth(january)
	check(token, "2025-01-01", nil, 0, first, week)

	started := checkContract(t, router, handler, planStartRequest(token, csrf, mixed.ID, startPlanBody), 201)
	var recording struct{ ID, Date string }
	if err := json.Unmarshal(started.Body.Bytes(), &recording); err != nil {
		t.Fatal(err)
	}
	active := &overviewActive{recording.ID, 1, recording.Date, "Утро", []domain.OverviewProgress{
		{Position: 1, Name: "Приседания", Type: "strength", SetCount: 2},
		{Position: 2, Name: "Бег", Type: "cardio"},
		{Position: 3, Name: "Приседания", Type: "strength"},
	}}
	check(token, active.Date, active, 0, first, empty)
	check(token, "2024-12-31", active, 1, first, overviewWeek{1, 3, []dayCounts{
		{"2024-12-30", 0, 1}, {"2024-12-31", 1, 1}, {"2025-01-05", 0, 1},
	}}, emptyPlans["2024-12-31"])
	checkMonth(calendarResponse{"2024-12", 1, 3, []dayCounts{
		{"2024-12-29", 0, 1}, {"2024-12-30", 0, 1}, {"2024-12-31", 1, 1},
	}})
	body := `{"version":1,"exercises":[` + strings.Join([]string{
		withSets(blockB, fullSet, completedSet, blankSet), withCardio(cardioBlock, run), withSets(blockA),
	}, ",") + `]}`
	checkContract(t, router, handler, exerciseListRequest(token, csrf, active.ID, body), 200)
	active.Version = 2
	active.Exercises[0].SetCount = 3
	active.Exercises[0].CompletedSetCount = 1
	active.Exercises[1].CardioCompleted = true
	check(token, "2097-01-01", active, 0, first, empty)
	check("overview-other", active.Date, nil, 0, nil, empty)
	checkContract(t, router, handler, exerciseListRequest(token, csrf, active.ID, `{"version":2,"exercises":[]}`), 200)
	active.Version = 3
	active.Exercises = []domain.OverviewProgress{}
	check(token, active.Date, active, 0, first, empty)
}
