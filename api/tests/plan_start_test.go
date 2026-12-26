package tests

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"net/http"
	"os"
	"reflect"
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

func planStartRequest(token, csrf, id, body string) *http.Request {
	req := workoutRequest(token, csrf, body)
	req.URL.Path = "/api/v1/workouts/" + id + "/plan/start"
	return req
}

const startPlanBody = `{"version":1,"utcOffsetMinutes":180}`

func TestStartPlanContract(t *testing.T) {
	router := contractRouter(t)
	digest := sha256.Sum256([]byte("valid"))
	auth := application.Auth{Store: &authStore{session: digest[:]}}
	session, err := auth.Session(t.Context(), "valid")
	if err != nil {
		t.Fatal(err)
	}
	csrf := session.CSRFToken
	handler := workoutHandler(auth, &workoutStore{})
	checkContract(t, router, handler, planStartRequest("expired", "", "42", startPlanBody), 401)
	checkContract(t, router, handler, planStartRequest("valid", "wrong", "42", startPlanBody), 403)
	checkContract(t, router, handler, planStartRequest("valid", csrf, "01", startPlanBody), 400)
	for _, body := range []string{
		`{}`, `{"version":1}`, `{"utcOffsetMinutes":0}`,
		`{"version":0,"utcOffsetMinutes":180}`, `{"version":1,"utcOffsetMinutes":null}`,
		`{"version":1,"utcOffsetMinutes":-721}`, `{"version":1,"utcOffsetMinutes":841}`,
		`{"version":1,"utcOffsetMinutes":180,"date":"2024-01-01"}`,
		`{"version":1,"utcOffsetMinutes":180,"exercises":[]}`,
	} {
		checkContract(t, router, handler, planStartRequest("valid", csrf, "42", body), 400)
	}
	checkContract(t, router, handler, planStartRequest("valid", csrf, "42", startPlanBody), 404)
}

func (s *workoutStore) StartPlan(context.Context, int64, int64, int32, domain.WorkoutStart) (domain.ActiveWorkout, bool, error) {
	return domain.ActiveWorkout{}, false, domain.ErrNotFound
}

func loginWorkoutUser(t *testing.T, db *pgxpool.Pool, auth application.Auth, token string) (int64, string) {
	t.Helper()
	ctx := t.Context()
	var id int64
	digest := sha256.Sum256([]byte(token))
	err := db.QueryRow(ctx, `WITH athlete AS (
            INSERT INTO identity.users(email) VALUES ($1) RETURNING id
        ) INSERT INTO identity.sessions(digest,user_id,expires_at)
          SELECT $2,id,now()+interval '1 hour' FROM athlete RETURNING user_id`, token+"@example.com", digest[:]).Scan(&id)
	if err != nil {
		t.Fatal(err)
	}
	session, err := auth.Session(ctx, token)
	if err != nil {
		t.Fatal(err)
	}
	return id, session.CSRFToken
}

func TestPlanStartPostgres(t *testing.T) {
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
	const token = "plan-start"
	owner, csrf := loginWorkoutUser(t, db, auth, token)
	defer db.Exec(ctx, "DELETE FROM identity.users WHERE id=$1", owner)
	other, foreign := loginWorkoutUser(t, db, auth, "foreign-plan")
	defer db.Exec(ctx, "DELETE FROM identity.users WHERE id=$1", other)
	check := func(req *http.Request, status int) string {
		t.Helper()
		return checkContract(t, router, handler, req, status).Body.String()
	}
	create := func(body string) string {
		t.Helper()
		var plan struct{ ID string }
		if err := json.Unmarshal([]byte(check(planRequest(token, csrf, body), 201)), &plan); err != nil {
			t.Fatal(err)
		}
		return plan.ID
	}
	// Move the fixture's date as if time has passed since the plan was made.
	setDate := func(id, date string) {
		t.Helper()
		if _, err := db.Exec(ctx, "UPDATE workouts.workouts SET workout_date=$2 WHERE id=$1", id, date); err != nil {
			t.Fatal(err)
		}
	}
	start := func(id string, version int) *http.Request {
		return planStartRequest(token, csrf, id, strings.Replace(startPlanBody, `"version":1`, `"version":`+strconv.Itoa(version), 1))
	}
	today := time.Now().UTC().Add(3 * time.Hour).Format(time.DateOnly)
	empty := create(planBody)
	check(start(empty, 1), 400)
	setDate(empty, today)
	goals := []string{withSets(blockB, setGoal, emptyGoal), withCardio(cardioBlock, strings.Replace(cardioGoal, "null", "20", 1)), withSets(blockA)}
	input := planWith(goals...)
	input = strings.Replace(input, "9d29ef50", "9d29ef51", 1)
	id := create(strings.Replace(input, `"exercises":`, `"name":"Утро","notes":"Темп","exercises":`, 1))
	setDate(id, "2024-12-31")
	check(planStartRequest("foreign-plan", foreign, id, startPlanBody), 404)
	if body := check(start(id, 2), 409); !strings.Contains(body, "plan_changed") {
		t.Fatal(body)
	}
	month := func() string { return check(calendarRequest(token, "month=2024-12"), 200) }
	if got := month(); !strings.Contains(got, `"goals":[{"setCount":2,"durationMinutes":null},{"setCount":0,"durationMinutes":20},{"setCount":0,"durationMinutes":null}]`) {
		t.Fatal(got)
	}
	original := check(getPlanRequest(token, id), 200)
	check(planCopyRequest("foreign-plan", id), 404)
	copyData := check(planCopyRequest(token, id), 200)
	if !strings.Contains(copyData, `"name":"Утро"`) || !strings.Contains(copyData, setGoal+","+emptyGoal) ||
		!strings.Contains(copyData, `"durationMinutes":20,"distanceMeters":5000`) || !strings.Contains(copyData, `"sets":[]`) {
		t.Fatal("missing plan goals", copyData)
	}
	first := checkConcurrentCreation(t, handler, start(id, 1), start(id, 1)).Body.String()
	type sourcePlan struct{ Name, Date string }
	type recording struct {
		ID, Date, Name, Notes string
		StartedAt             time.Time
		SourcePlan            *sourcePlan
		PlanGoals             []any
		Exercises             json.RawMessage
	}
	var active recording
	if err := json.Unmarshal([]byte(first), &active); err != nil || active.ID == id || active.Name != "Утро" || active.Notes != "Темп" || active.Date != today || active.StartedAt.Format(time.DateOnly) != today {
		t.Fatal(first, err)
	}
	var expected []any
	if err := json.Unmarshal([]byte("["+strings.Join(goals, ",")+"]"), &expected); err != nil {
		t.Fatal(err)
	}
	source := sourcePlan{"Утро", "2024-12-31"}
	if active.SourcePlan == nil || *active.SourcePlan != source || !reflect.DeepEqual(active.PlanGoals, expected) {
		t.Fatal("missing source plan or reordered goals", first)
	}
	results := string(active.Exercises)
	if !strings.Contains(results, strings.Replace(blankSet, "000000000002", "000000000001", 1)+","+blankSet) ||
		!strings.Contains(results, `"cardio":{"durationMinutes":null,"distanceMeters":null,"completed":false}`) ||
		strings.Index(results, "10000000-0000-4000-8000-000000000002") > strings.Index(results, "10000000-0000-4000-8000-000000000003") ||
		strings.Index(results, "10000000-0000-4000-8000-000000000003") > strings.Index(results, "10000000-0000-4000-8000-000000000001") {
		t.Fatal("wrong order or copied goals", first)
	}
	if got := check(workoutRequest(token, "", ""), 200); got != first {
		t.Fatal("different after reload", got)
	}
	check(getPlanRequest(token, id), 404)
	check(deletePlanRequest(token, csrf, id, "1"), 404)
	check(updatePlanRequest(token, csrf, id, editBody), 404)
	if got := month(); !strings.Contains(got, `"plannedCount":0`) {
		t.Fatal(got)
	}
	before := check(getPlanRequest(token, empty), 200)
	if body := check(start(empty, 1), 409); !strings.Contains(body, "workout_active") {
		t.Fatal(body)
	}
	if check(getPlanRequest(token, empty), 200) != before || check(workoutRequest(token, "", ""), 200) != first {
		t.Fatal("conflicting start changed the other plan or recording")
	}
	checkSaved := func(body string) {
		t.Helper()
		var saved recording
		if err := json.Unmarshal([]byte(body), &saved); err != nil || saved.SourcePlan == nil ||
			*saved.SourcePlan != source || !reflect.DeepEqual(saved.PlanGoals, expected) ||
			!strings.Contains(string(saved.Exercises), completedSet) {
			t.Fatal("lost goals or results after saving", body, err)
		}
	}
	changed := check(exerciseListRequest(token, csrf, active.ID, `{"version":1,"exercises":[`+withSets(blockA, completedSet)+`]}`), 200)
	checkSaved(changed)
	if got := check(start(id, 1), 200); got != changed {
		t.Fatal("retry overwrote results", got)
	}
	edit := `{"version":2,"date":"2025-01-01","name":"День","notes":""}`
	checkSaved(check(detailsRequest(token, csrf, active.ID, edit), 200))
	checkSaved(check(workoutRequest(token, "", ""), 200))
	var conflict struct{ Workout json.RawMessage }
	if err := json.Unmarshal([]byte(check(detailsRequest(token, csrf, active.ID, edit), 409)), &conflict); err != nil {
		t.Fatal(err)
	}
	checkSaved(string(conflict.Workout))
	check(cancellationRequest(token, csrf, active.ID, `{"version":2}`), 409)
	check(getPlanRequest(token, id), 404)
	check(cancellationRequest(token, csrf, active.ID, `{"version":3}`), 204)
	check(workoutRequest(token, "", ""), 204)
	check(summaryRequest(token, active.ID), 404)
	if restored := check(getPlanRequest(token, id), 200); restored != strings.Replace(original, `"version":1`, `"version":2`, 1) {
		t.Fatal("lost original plan", restored)
	}
	check(start(id, 1), 409)
	var resumed recording
	if err := json.Unmarshal([]byte(check(start(id, 2), 201)), &resumed); err != nil || resumed.ID == active.ID ||
		string(resumed.Exercises) != results || !reflect.DeepEqual(resumed.PlanGoals, expected) {
		t.Fatal(err, resumed)
	}
	const runResult = `{"durationMinutes":22,"distanceMeters":3200,"completed":true}`
	mixed := withSets(blockB, fullSet, completedSet) + "," + withCardio(cardioBlock, runResult)
	check(exerciseListRequest(token, csrf, resumed.ID, `{"version":1,"exercises":[`+mixed+`]}`), 200)
	completed := check(completionRequest(token, csrf, resumed.ID, `{"version":2}`), 200)
	if retry := check(completionRequest(token, csrf, resumed.ID, `{"version":2}`), 200); retry != completed {
		t.Fatal("completion retry changed the result", retry)
	}
	check(cancellationRequest(token, csrf, resumed.ID, `{"version":2}`), 404)
	if summary := check(summaryRequest(token, resumed.ID), 200); !strings.Contains(summary, `"sets":[{"number":2,"weightGrams":null,"reps":10}]`) ||
		!strings.Contains(summary, `"cardio":{"durationMinutes":22,"distanceMeters":3200}`) {
		t.Fatal("expected only recorded results", summary)
	}
	check(start(id, 2), 404)
	check(getPlanRequest(token, id), 404)
	if got := month(); !strings.Contains(got, `"days":[]`) {
		t.Fatal(got)
	}
	if got := check(calendarRequest(token, "month="+today[:7]), 200); !strings.Contains(got, `"completedCount":1,"plannedCount":1`) {
		t.Fatal(got)
	}
	cat := exercisepg.Catalog{DB: db, Workouts: store}
	draft := catalog.Draft{Name: "Мой бег", Type: catalog.Cardio}
	run, _, err := cat.Insert(ctx, owner, draft)
	if err != nil {
		t.Fatal(err)
	}
	personal := strings.Replace(cardioBlock, `"33"`, `"`+strconv.FormatInt(run.ID, 10)+`"`, 1)
	personalID := create(strings.Replace(planWith(withCardio(personal, cardioGoal)), "9d29ef50", "9d29ef52", 1))
	setDate(personalID, today)
	group := catalog.Legs
	if _, err := cat.Update(ctx, owner, run.ID, catalog.Draft{Name: draft.Name, Type: catalog.Strength, MuscleGroup: &group}); err != nil {
		t.Fatal(err)
	}
	check(planCopyRequest(token, personalID), 409)
	if got := check(start(personalID, 1), 409); !strings.Contains(got, "plan_exercise_changed") {
		t.Fatal(got)
	}
	check(workoutRequest(token, "", ""), 204)
	if got := check(getPlanRequest(token, personalID), 200); !strings.Contains(got, `"isPersonal":true`) {
		t.Fatal("expected personal exercise in plan", got)
	}
	if _, err := cat.Update(ctx, owner, run.ID, draft); err != nil {
		t.Fatal(err)
	}
	if err := cat.Archive(ctx, owner, run.ID); err != nil {
		t.Fatal(err)
	}
	var archived struct{ ID string }
	if err := json.Unmarshal([]byte(check(start(personalID, 1), 201)), &archived); err != nil {
		t.Fatal(err)
	}
	check(cancellationRequest(token, csrf, archived.ID, `{"version":1}`), 204)
	var blank recording
	if got := check(start(empty, 1), 201); json.Unmarshal([]byte(got), &blank) != nil ||
		blank.SourcePlan == nil || *blank.SourcePlan != (sourcePlan{"", today}) ||
		string(blank.Exercises) != "[]" || blank.PlanGoals == nil || len(blank.PlanGoals) != 0 {
		t.Fatal("missing empty source plan", got)
	}
	// Account deletion must remove both the active workout and its linked plan.
	if _, err := db.Exec(ctx, "DELETE FROM identity.users WHERE id=$1", owner); err != nil {
		t.Fatal(err)
	}
}
