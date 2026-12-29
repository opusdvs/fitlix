package tests

import (
	"encoding/json"
	"net/http"
	"os"
	"reflect"
	"strconv"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
	exercisehttp "github.com/opusdvs/fitlix/api/internal/exercises/adapters/http"
	exercisepg "github.com/opusdvs/fitlix/api/internal/exercises/adapters/postgres"
	exerciseapp "github.com/opusdvs/fitlix/api/internal/exercises/application"
	catalog "github.com/opusdvs/fitlix/api/internal/exercises/domain"
	authhttp "github.com/opusdvs/fitlix/api/internal/identity/adapters/http"
	"github.com/opusdvs/fitlix/api/internal/identity/adapters/postgres"
	"github.com/opusdvs/fitlix/api/internal/identity/application"
	workoutpg "github.com/opusdvs/fitlix/api/internal/workouts/adapters/postgres"
)

func TestHistoryPostgres(t *testing.T) {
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
	store := workoutpg.Store{DB: db, Catalog: exercisepg.WorkoutCatalog{}}
	exercises := exercisepg.Catalog{DB: db, Workouts: store}
	handler := workoutHandler(auth, store)
	router := contractRouter(t)
	owner, csrf := loginWorkoutUser(t, db, auth, "history")
	other, _ := loginWorkoutUser(t, db, auth, "history-other")
	defer db.Exec(ctx, "DELETE FROM identity.users WHERE id IN ($1,$2)", owner, other)
	list := exercisehttp.Handler{Catalog: exerciseapp.Catalog{Store: exercises}}
	catalogHandler := (authhttp.Handler{Auth: auth}).RequireSession(list.List)
	type recentItem struct{ ExerciseID, Date string }
	recent := func(token string, want ...recentItem) {
		t.Helper()
		req := workoutRequest(token, "", "")
		req.URL.Path = "/api/v1/exercises"
		body := checkContract(t, router, catalogHandler, req, 200).Body.Bytes()
		var got struct{ Recent []recentItem }
		if err := json.Unmarshal(body, &got); err != nil {
			t.Fatal(err)
		}
		if !reflect.DeepEqual(got.Recent, want) {
			t.Fatalf("recent exercises: got %v, want %v", got.Recent, want)
		}
	}
	check := func(req *http.Request, status int) []byte {
		t.Helper()
		return checkContract(t, router, handler, req, status).Body.Bytes()
	}
	type set struct {
		Number      int
		WeightGrams *int
		Reps        int
	}
	type cardio struct {
		DurationMinutes int
		DistanceMeters  *int
	}
	type result struct {
		Position int
		Sets     []set
		Cardio   *cardio
	}
	type entry struct {
		ID, Date, Name string
		Results        []result
	}
	history := func(token, id string, want ...entry) {
		t.Helper()
		if want == nil {
			want = []entry{}
		}
		for _, query := range []string{"", "countOnly=true"} {
			var got struct {
				Exercise     struct{ ID string }
				WorkoutCount int
				Workouts     []entry
			}
			body := check(historyRequest(token, id, query), 200)
			if err := json.Unmarshal(body, &got); err != nil {
				t.Fatal(err)
			}
			if got.Exercise.ID != id || got.WorkoutCount != len(want) ||
				(query == "" && !reflect.DeepEqual(got.Workouts, want)) || (query != "" && got.Workouts != nil) {
				t.Fatalf("history %s: got %s, want %v", query, body, want)
			}
		}
	}
	create := func() int64 {
		t.Helper()
		item, created, err := exercises.Insert(ctx, owner, catalog.Draft{Name: "Интервалы", Type: catalog.Cardio})
		if err != nil || !created {
			t.Fatal("cannot create exercise", err)
		}
		return item.ID
	}
	runID := create()
	run := strconv.FormatInt(runID, 10)
	history("history", run)
	check(historyRequest("history-other", run, ""), 404)
	check(historyRequest("history-other", run, "countOnly=true"), 404)
	check(planRequest("history", csrf, planBody), 201)
	start := func(blocks string) string {
		t.Helper()
		var workout struct{ ID string }
		body := check(workoutRequest("history", csrf, `{"utcOffsetMinutes":0,"date":"2024-02-29"}`), 201)
		if err := json.Unmarshal(body, &workout); err != nil {
			t.Fatal(err)
		}
		check(exerciseListRequest("history", csrf, workout.ID, `{"version":1,"exercises":[`+blocks+`]}`), 200)
		return workout.ID
	}
	finish := func(id string) {
		t.Helper()
		check(completionRequest("history", csrf, id, `{"version":2}`), 200)
	}
	personal := strings.Replace(cardioBlock, `"33"`, `"`+run+`"`, 1)
	first := start(withSets(blockA, fullSet) + "," + withCardio(personal, `{"durationMinutes":17,"distanceMeters":null,"completed":true}`))
	history("history", run)
	recent("history")
	finish(first)
	recent("history", recentItem{run, "2024-02-29"})
	recent("history-other")
	history("history", "1")
	intervals := entry{first, "2024-02-29", "", []result{{Position: 2, Cardio: &cardio{17, nil}}}}
	for _, favorite := range []bool{true, false} {
		if err := exercises.SetFavorite(ctx, owner, runID, favorite); err != nil {
			t.Fatal(err)
		}
		history("history", run, intervals)
	}
	if _, err := exercises.Update(ctx, owner, runID, catalog.Draft{Name: "Интервалы", Type: catalog.Strength, MuscleGroup: new(catalog.Legs)}); err != nil {
		t.Fatal(err)
	}
	if err := exercises.Archive(ctx, owner, runID); err != nil {
		t.Fatal(err)
	}
	history("history", run, intervals)
	history("history", strconv.FormatInt(create(), 10))
	recent("history")
	check(historyRequest("history-other", run, ""), 404)

	second := start(strings.Join([]string{
		withSets(blockA, strings.Replace(fullSet, "false", "true", 1), blankSet, completedSet),
		withCardio(cardioBlock, `{"durationMinutes":20,"distanceMeters":3025,"completed":true}`),
		withSets(blockB, completedSet),
	}, ","))
	finish(second)
	third := start(withSets(blockA, completedSet) + "," + withCardio(cardioBlock, `{"durationMinutes":15,"distanceMeters":null,"completed":false}`))
	finish(third)
	recent("history", recentItem{"1", "2024-02-29"}, recentItem{"33", "2024-02-29"})
	for _, favorite := range []bool{true, false} {
		if err := exercises.SetFavorite(ctx, owner, 33, favorite); err != nil {
			t.Fatal(err)
		}
		history("history", "33", entry{second, "2024-02-29", "", []result{{Position: 2, Cardio: &cardio{20, new(3025)}}}})
	}
	history("history-other", "1")
	repeated := entry{second, "2024-02-29", "", []result{
		{Position: 1, Sets: []set{{1, new(62750), 8}, {3, nil, 10}}},
		{Position: 3, Sets: []set{{1, nil, 10}}},
	}}
	history("history", "1", entry{third, "2024-02-29", "", []result{{Position: 1, Sets: []set{{1, nil, 10}}}}}, repeated)
	edit := `{"version":3,"utcOffsetMinutes":0,"name":"Зал","date":"2024-02-28","notes":"","exercises":[
		{"position":1,"sets":[{"number":1,"weightGrams":0,"reps":12}]}]}`
	check(editSummaryRequest("history", csrf, third, edit), 200)
	history("history", "1", repeated, entry{third, "2024-02-28", "Зал", []result{{Position: 1, Sets: []set{{1, new(0), 12}}}}})
	check(deleteSummaryRequest("history", csrf, third, "4"), 204)
	history("history", "1", repeated)
	fourth := start(withCardio(cardioBlock, `{"durationMinutes":10,"distanceMeters":null,"completed":true}`))
	finish(fourth)
	recent("history", recentItem{"33", "2024-02-29"}, recentItem{"1", "2024-02-29"})
	check(deleteSummaryRequest("history", csrf, fourth, "3"), 204)
	recent("history", recentItem{"1", "2024-02-29"}, recentItem{"33", "2024-02-29"})
	for range 2 {
		finish(start(withSets(blockA, completedSet)))
	}
	recent("history", recentItem{"1", "2024-02-29"}, recentItem{"33", "2024-02-29"})
	finish(start(withSets(blockA, completedSet)))
	recent("history", recentItem{"1", "2024-02-29"})
}
