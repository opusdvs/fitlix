package tests

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"net/http"
	"os"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	exercisepg "github.com/opusdvs/fitlix/api/internal/exercises/adapters/postgres"
	catalog "github.com/opusdvs/fitlix/api/internal/exercises/domain"
	"github.com/opusdvs/fitlix/api/internal/identity/adapters/postgres"
	"github.com/opusdvs/fitlix/api/internal/identity/application"
	workoutpg "github.com/opusdvs/fitlix/api/internal/workouts/adapters/postgres"
	"github.com/opusdvs/fitlix/api/internal/workouts/domain"
)

func repeatRequest(token, csrf, id, body string) *http.Request {
	req := workoutRequest(token, csrf, body)
	req.URL.Path = "/api/v1/workouts/" + id + "/repeat"
	return req
}

func (s *workoutStore) Repeat(context.Context, int64, int64, int32, domain.WorkoutStart) (domain.ActiveWorkout, bool, error) {
	return domain.ActiveWorkout{}, false, domain.ErrNotFound
}

func TestRepeatContract(t *testing.T) {
	router := contractRouter(t)
	digest := sha256.Sum256([]byte("valid"))
	auth := application.Auth{Store: &authStore{session: digest[:]}}
	session, err := auth.Session(t.Context(), "valid")
	if err != nil {
		t.Fatal(err)
	}
	csrf := session.CSRFToken
	handler := workoutHandler(auth, &workoutStore{})
	checkContract(t, router, handler, repeatRequest("expired", "", "42", startPlanBody), 401)
	checkContract(t, router, handler, repeatRequest("valid", "wrong", "42", startPlanBody), 403)
	for _, body := range []string{
		`{}`, `{"version":0,"utcOffsetMinutes":0}`, `{"version":1,"utcOffsetMinutes":841}`,
		`{"version":1,"utcOffsetMinutes":0,"date":"2024-01-01"}`,
		`{"version":1,"utcOffsetMinutes":0,"exercises":[]}`,
	} {
		checkContract(t, router, handler, repeatRequest("valid", csrf, "42", body), 400)
	}
	checkContract(t, router, handler, repeatRequest("valid", csrf, "42", startPlanBody), 404)
}

func TestRepeatPostgres(t *testing.T) {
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
	handler := workoutHandler(auth, store)
	router := contractRouter(t)
	const token = "repeat"
	owner, csrf := loginWorkoutUser(t, db, auth, token)
	other, foreign := loginWorkoutUser(t, db, auth, "other-repeat")
	defer db.Exec(ctx, "DELETE FROM identity.users WHERE id IN ($1,$2)", owner, other)
	check := func(req *http.Request, status int) string {
		t.Helper()
		return checkContract(t, router, handler, req, status).Body.String()
	}
	cat := exercisepg.Catalog{DB: db, Workouts: store}
	draft := catalog.Draft{Name: "Мой бег", Type: catalog.Cardio}
	run, _, err := cat.Insert(ctx, owner, draft)
	if err != nil {
		t.Fatal(err)
	}
	personal := strings.Replace(cardioBlock, `"33"`, `"`+strconv.FormatInt(run.ID, 10)+`"`, 1)
	var original struct{ ID string }
	if err := json.Unmarshal([]byte(check(workoutRequest(token, csrf, `{"utcOffsetMinutes":0}`), 201)), &original); err != nil {
		t.Fatal(err)
	}
	id := original.ID
	check(planCopyRequest(token, id), 404)
	repeat := func() *http.Request { return repeatRequest(token, csrf, id, `{"version":4,"utcOffsetMinutes":-720}`) }
	check(repeat(), 404)
	check(detailsRequest(token, csrf, id, `{"version":1,"date":"2024-12-31","name":"Вечер","notes":"Вчера"}`), 200)
	mixed := withSets(blockB, fullSet, completedSet) + "," + withCardio(personal, `{"durationMinutes":22,"distanceMeters":3200,"completed":true}`) + "," + withSets(blockA, blankSet)
	check(exerciseListRequest(token, csrf, id, `{"version":2,"exercises":[`+mixed+`]}`), 200)
	check(completionRequest(token, csrf, id, `{"version":3}`), 200)
	before := check(summaryRequest(token, id), 200)
	check(planCopyRequest("other-repeat", id), 404)
	copyBody := check(planCopyRequest(token, id), 200)
	var copyData struct {
		Name    string
		Version int
	}
	if err := json.Unmarshal([]byte(copyBody), &copyData); err != nil || copyData.Name != "Вечер" || copyData.Version != 4 {
		t.Fatal("wrong source", copyBody, err)
	}
	checkEmptyStructure(t, copyBody)
	check(workoutRequest(token, "", ""), 204)
	check(repeatRequest("other-repeat", foreign, id, startPlanBody), 404)
	if got := check(repeatRequest(token, csrf, id, startPlanBody), 409); !strings.Contains(got, "workout_changed") {
		t.Fatal(got)
	}
	group := catalog.Legs
	if _, err := cat.Update(ctx, owner, run.ID, catalog.Draft{Name: draft.Name, Type: catalog.Strength, MuscleGroup: &group}); err != nil {
		t.Fatal(err)
	}
	if got := check(repeat(), 409); !strings.Contains(got, "workout_exercise_changed") {
		t.Fatal(got)
	}
	check(planCopyRequest(token, id), 409)
	check(workoutRequest(token, "", ""), 204)
	if _, err := cat.Update(ctx, owner, run.ID, draft); err != nil {
		t.Fatal(err)
	}
	if err := cat.Archive(ctx, owner, run.ID); err != nil {
		t.Fatal(err)
	}
	// An archived exercise can only come from the same block in an owned source.
	body := planWith(withCardio(personal, cardioGoal))
	check(planRequest(token, csrf, body), 400)
	from := func(source, input string) string {
		return strings.Replace(input, "{", `{"copyFrom":"`+source+`",`, 1)
	}
	check(planRequest("other-repeat", foreign, from(id, body)), 400)
	check(planRequest(token, csrf, from(id, strings.Replace(body, "10000000-", "10000001-", 1))), 400)
	savedCopy := check(planRequest(token, csrf, from(id, body)), 201)
	var savedPlan struct{ ID string }
	if json.Unmarshal([]byte(savedCopy), &savedPlan) != nil || savedPlan.ID == "" || savedPlan.ID == id ||
		!strings.Contains(savedCopy, cardioGoal) {
		t.Fatal("missing copied personal goal", savedCopy)
	}
	if check(planRequest(token, csrf, from(id, body)), 200) != savedCopy {
		t.Fatal("copy retry changed saved plan")
	}
	check(planRequest(token, csrf, from(savedPlan.ID, strings.Replace(body, "9d29ef50", "9d29ef51", 1))), 201)
	first := checkConcurrentCreation(t, handler, repeat(), repeat()).Body.String()
	var active struct {
		ID, Name, Notes, Date string
		SourceWorkout         struct {
			ID, Date string
			Version  int
		}
	}
	if err := json.Unmarshal([]byte(first), &active); err != nil {
		t.Fatal(err)
	}
	source := active.SourceWorkout
	today := time.Now().UTC().Add(-12 * time.Hour).Format(time.DateOnly)
	if active.ID == id || active.Name != "Вечер" || active.Notes != "" || active.Date != today ||
		source.ID != id || source.Date != "2024-12-31" || source.Version != 4 {
		t.Fatal("wrong repeated workout", first)
	}
	checkEmptyStructure(t, first)
	checkPrevious(t, first, `[
		{"blockId":"10000000-0000-4000-8000-000000000002","date":"2024-12-31","sets":[
			{"id":"20000000-0000-4000-8000-000000000003","weightGrams":null,"reps":10}]},
		{"blockId":"10000000-0000-4000-8000-000000000003","date":"2024-12-31","cardio":{"durationMinutes":22,"distanceMeters":3200}}
	]`)
	if check(workoutRequest(token, "", ""), 200) != first {
		t.Fatal("changed on reload")
	}
	saved := check(exerciseListRequest(token, csrf, active.ID, `{"version":1,"exercises":[`+withSets(blockB, completedSet)+`]}`), 200)
	if check(repeat(), 200) != saved || !strings.Contains(saved, `"sourceWorkout"`) {
		t.Fatal("retry overwrote results", saved)
	}
	check(cancellationRequest(token, csrf, active.ID, `{"version":2}`), 204)
	if check(summaryRequest(token, id), 200) != before {
		t.Fatal("changed source on cancellation")
	}
	var unrelated struct{ ID string }
	if err := json.Unmarshal([]byte(check(workoutRequest(token, csrf, `{"utcOffsetMinutes":0}`), 201)), &unrelated); err != nil {
		t.Fatal(err)
	}
	if got := check(repeat(), 409); !strings.Contains(got, "workout_active") {
		t.Fatal(got)
	}
	check(cancellationRequest(token, csrf, unrelated.ID, `{"version":1}`), 204)
	second := check(repeat(), 201)
	const edit = `{"version":4,"utcOffsetMinutes":0,"name":"Изменено","date":"2025-01-01","notes":"","exercises":[
		{"position":1,"sets":[{"number":2,"weightGrams":50000,"reps":11}]},
		{"position":2,"cardio":{"durationMinutes":35,"distanceMeters":3000}}]}`
	check(editSummaryRequest(token, csrf, id, edit), 200)
	if check(workoutRequest(token, "", ""), 200) != second {
		t.Fatal("editing the original changed the snapshot")
	}
	check(deleteSummaryRequest(token, csrf, id, "5"), 204)
	if check(workoutRequest(token, "", ""), 200) != second || check(repeat(), 200) != second {
		t.Fatal("source deletion changed the recording")
	}
}

func checkEmptyStructure(t *testing.T, body string) {
	t.Helper()
	var record struct {
		Exercises []struct {
			ID   string
			Sets []struct {
				ID                string
				WeightGrams, Reps *int
				Completed         bool
			}
			Cardio *struct {
				DurationMinutes, DistanceMeters *int
				Completed                       bool
			}
		}
	}
	if err := json.Unmarshal([]byte(body), &record); err != nil {
		t.Fatal(err)
	}
	blocks := record.Exercises
	if len(blocks) != 3 || blocks[0].ID != "10000000-0000-4000-8000-000000000002" ||
		blocks[1].ID != "10000000-0000-4000-8000-000000000003" ||
		blocks[2].ID != "10000000-0000-4000-8000-000000000001" {
		t.Fatal("wrong block order or missing skipped exercise", body)
	}
	if len(blocks[0].Sets) != 2 || len(blocks[2].Sets) != 1 ||
		blocks[0].Sets[0].ID != "20000000-0000-4000-8000-000000000001" ||
		blocks[0].Sets[1].ID != "20000000-0000-4000-8000-000000000003" ||
		blocks[2].Sets[0].ID != "20000000-0000-4000-8000-000000000002" {
		t.Fatal("wrong set order or missing skipped set", body)
	}
	for _, block := range blocks {
		for _, set := range block.Sets {
			if set.WeightGrams != nil || set.Reps != nil || set.Completed {
				t.Fatal("copied results", body)
			}
		}
	}
	if c := blocks[1].Cardio; c == nil || c.DurationMinutes != nil || c.DistanceMeters != nil || c.Completed {
		t.Fatal("copied cardio", body)
	}
}
