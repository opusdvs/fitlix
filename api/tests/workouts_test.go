package tests

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	exercisepg "github.com/opusdvs/fitlix/api/internal/exercises/adapters/postgres"
	catalog "github.com/opusdvs/fitlix/api/internal/exercises/domain"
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
	mux.HandleFunc("GET /api/v1/exercises/{id}/history", identity.RequireSession(handler.ExerciseHistory))
	mux.HandleFunc("POST /api/v1/workouts", identity.RequireSession(handler.Start))
	mux.HandleFunc("POST /api/v1/workouts/plans", identity.RequireSession(handler.CreatePlan))
	mux.HandleFunc("POST /api/v1/workouts/{id}/plan/start", identity.RequireSession(handler.StartPlan))
	mux.HandleFunc("POST /api/v1/workouts/{id}/repeat", identity.RequireSession(handler.Repeat))
	mux.HandleFunc("GET /api/v1/workouts/{id}/plan", identity.RequireSession(handler.Plan))
	mux.HandleFunc("GET /api/v1/workouts/{id}/plan-copy", identity.RequireSession(handler.PlanCopy))
	mux.HandleFunc("PUT /api/v1/workouts/{id}/plan", identity.RequireSession(handler.UpdatePlan))
	mux.HandleFunc("DELETE /api/v1/workouts/{id}/plan", identity.RequireSession(handler.DeletePlan))
	mux.HandleFunc("GET /api/v1/workouts/overview", identity.RequireSession(handler.Overview))
	mux.HandleFunc("GET /api/v1/workouts/calendar", identity.RequireSession(handler.Calendar))
	mux.HandleFunc("GET /api/v1/workouts/active", identity.RequireSession(handler.Active))
	mux.HandleFunc("GET /api/v1/workouts/{id}/summary", identity.RequireSession(handler.Summary))
	mux.HandleFunc("PUT /api/v1/workouts/{id}/summary", identity.RequireSession(handler.UpdateSummary))
	mux.HandleFunc("DELETE /api/v1/workouts/{id}/summary", identity.RequireSession(handler.DeleteSummary))
	mux.HandleFunc("PUT /api/v1/workouts/{id}/exercises", identity.RequireSession(handler.UpdateExercises))
	mux.HandleFunc("PUT /api/v1/workouts/{id}/details", identity.RequireSession(handler.UpdateDetails))
	mux.HandleFunc("PUT /api/v1/workouts/{id}/completion", identity.RequireSession(handler.Complete))
	mux.HandleFunc("PUT /api/v1/workouts/{id}/cancellation", identity.RequireSession(handler.Cancel))
	return mux
}

type workoutStore struct {
	plan      domain.Plan
	requestID string
	active    domain.ActiveWorkout
	err       error
}

func (s *workoutStore) Active(context.Context, int64) (domain.ActiveWorkout, bool, error) {
	return s.active, s.active.ID != 0, s.err
}

func (s *workoutStore) UpdateDetails(_ context.Context, _ int64, id int64, details domain.Details) (domain.ActiveWorkout, bool, error) {
	if id != s.active.ID || details.Version != s.active.Version {
		return domain.ActiveWorkout{}, false, nil
	}
	s.active.Details = details
	s.active.Version++
	return s.active, true, nil
}

func (s *workoutStore) Start(_ context.Context, _ int64, start domain.WorkoutStart, blocks []domain.Block) (domain.ActiveWorkout, bool, error) {
	if s.active.ID != 0 || s.err != nil {
		return s.active, false, s.err
	}
	s.active = domain.ActiveWorkout{ID: 9007199254740993, StartedAt: start.StartedAt, Exercises: testBlocks(blocks),
		Details: domain.Details{Date: start.Date, Version: 1}}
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

func detailsRequest(token, csrf, id, body string) *http.Request {
	req := workoutRequest(token, csrf, body)
	req.Method = "PUT"
	req.URL.Path = "/api/v1/workouts/" + id + "/details"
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
		`{"UTCOffsetMinutes":180}`, `{"utcOffsetMinutes":0,"Date":"2024-02-29"}`,
		`{"utcOffsetMinutes":0,"date":null}`, `{"utcOffsetMinutes":0,"date":""}`,
		`{"utcOffsetMinutes":0,"date":"2025-02-29"}`, `{"utcOffsetMinutes":0,"date":"9999-12-31"}`,
	} {
		request(invalid, 400)
	}
	request("", 204)
	store.err = errors.New("offline")
	request("", 503)
	request(start, 503)
	store.err = nil
	first := request(`{"utcOffsetMinutes":180,"date":"2024-02-28"}`, 201)
	if strings.Contains(first, `"planGoals"`) {
		t.Fatal("an unplanned workout must omit planGoals", first)
	}
	if !strings.Contains(first, `"id":"9007199254740993"`) || !strings.Contains(first, `+03:00"`) ||
		!strings.Contains(first, `"date":"2024-02-28"`) {
		t.Fatal("wrong ID, workout date or local time", first)
	}
	if request(`{"utcOffsetMinutes":0,"date":"2024-01-01"}`, 200) != first || request("", 200) != first {
		t.Fatal("reopening changed the workout")
	}
	const id = "9007199254740993"
	save := func(body string, status int) string {
		return check(detailsRequest("valid", session.CSRFToken, id, body), status)
	}
	const details = `{"name":"Ноги","date":"2024-02-29","notes":"До обеда\nЛегко","version":1}`
	check(detailsRequest("expired", "", id, details), 401)
	check(detailsRequest("valid", "other", id, details), 403)
	check(detailsRequest("valid", session.CSRFToken, "01", details), 400)
	check(detailsRequest("valid", session.CSRFToken, "1", details), 404)
	for _, invalid := range []string{
		`{}`, `null`, strings.Replace(details, `"name"`, `"Name"`, 1),
		strings.Replace(details, `"Ноги"`, "null", 1),
		strings.Replace(details, `"version":1`, `"version":0`, 1),
		strings.Replace(details, `"version":1`, `"version":1,"ownerId":2`, 1),
		strings.Replace(details, "Ноги", strings.Repeat("ё", 101), 1),
		strings.Replace(details, "Ноги", `Тест\n123`, 1),
		strings.Replace(details, "До обеда", `\u0000`, 1),
		strings.Replace(details, "До обеда", strings.Repeat("я", 2001), 1),
		strings.Replace(details, "2024-02-29", "2025-02-29", 1),
		strings.Replace(details, "2024-02-29", "9999-12-31", 1),
	} {
		save(invalid, 400)
	}
	edited := save(details, 200)
	if !strings.Contains(edited, `"version":2`) || !strings.Contains(edited, `"date":"2024-02-29"`) ||
		!strings.Contains(edited, `"notes":"До обеда\nЛегко"`) || !strings.Contains(edited, `"name":"Ноги"`) ||
		request(start, 200) != edited || request("", 200) != edited {
		t.Fatal("workout details not saved", edited)
	}
	if !strings.Contains(save(details, 409), strings.TrimSpace(edited)) {
		t.Fatal("conflict missing latest workout")
	}
	long := `{"name":"` + strings.Repeat("ф", 100) + `","date":"2024-02-29","notes":"` + strings.Repeat("💪", 2000) + `","version":2}`
	save(long, 200)
	cleared := save(`{"name":"","date":"2024-02-29","notes":"","version":3}`, 200)
	if !strings.Contains(cleared, `"notes":""`) || !strings.Contains(cleared, `"name":""`) {
		t.Fatal("expected empty name and notes", cleared)
	}
}

func checkConcurrentCreation(t *testing.T, handler http.Handler, a, b *http.Request) *httptest.ResponseRecorder {
	t.Helper()
	ready := make(chan struct{})
	responses := make(chan *httptest.ResponseRecorder, 2)
	for _, req := range []*http.Request{a, b} {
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
		t.Fatalf("concurrent requests returned %d %s and %d %s", first.Code, first.Body, second.Code, second.Body)
	}
	return first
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
	store := workoutpg.Store{DB: db, Catalog: exercisepg.WorkoutCatalog{}}
	handler := workoutHandler(auth, store)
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

	first := checkConcurrentCreation(t, handler,
		workoutRequest("phone", phone, `{"utcOffsetMinutes":840}`),
		workoutRequest("desktop", desktop, `{"utcOffsetMinutes":-720}`))
	var workout struct {
		ID          string
		Name, Notes string
		Version     int
		Date        string
		StartedAt   time.Time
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
	t.Run("independent plans and concurrent retries", func(t *testing.T) {
		checkConcurrentCreation(t, handler, planRequest("phone", phone, planBody), planRequest("desktop", desktop, planBody))
		secondPlan := strings.Replace(planBody, "9d29ef50", "9d29ef51", 1)
		checkContract(t, router, handler, planRequest("phone", phone, secondPlan), 201)
		changed := strings.TrimSuffix(planBody, "}") + `,"name":"Растяжка","notes":"Вечером"}`
		checkContract(t, router, handler, planRequest("phone", phone, changed), 409)
		checkContract(t, router, handler, planRequest("other", foreign, changed), 201)
		checkContract(t, router, handler, planRequest("other", foreign, changed), 200)
		for token, count := range map[string]int{"desktop": 2, "other": 1} {
			w := checkContract(t, router, handler, calendarRequest(token, "month=2096-02"), 200)
			var got calendarResponse
			if err := json.Unmarshal(w.Body.Bytes(), &got); err != nil || len(got.Days) != 1 ||
				got.Days[0] != (dayCounts{"2096-02-29", 0, count}) || got.PlannedCount != count ||
				strings.Contains(w.Body.String(), "Вечером") != (token == "other") {
				t.Fatal(token, w.Body, err)
			}
		}
		if checkContract(t, router, handler, workoutRequest("phone", "", ""), 200).Body.String() != first.Body.String() {
			t.Fatal("planning changed the active workout")
		}
		checkContract(t, router, handler, workoutRequest("other", "", ""), 204)
	})
	t.Run("mixed plan goals", func(t *testing.T) {
		athlete := user("plan-goals@example.com")
		defer db.Exec(ctx, "DELETE FROM identity.users WHERE id=$1", athlete)
		csrf := login(athlete, "planner")
		for _, invalid := range []string{
			withSets(cardioBlock), withCardio(blockA, cardioGoal),
			withSets(strings.Replace(blockA, `"exerciseId":"1"`, `"exerciseId":"999999"`, 1)),
		} {
			body := planWith(withSets(blockB, setGoal), invalid)
			checkContract(t, router, handler, planRequest("planner", csrf, body), 400)
		}
		empty := checkContract(t, router, handler, calendarRequest("planner", "month=2096-02"), 200)
		if !strings.Contains(empty.Body.String(), `"plannedCount":0`) {
			t.Fatal("invalid goals left a partial plan", empty.Body)
		}
		input := planWith(withSets(blockB, setGoal, emptyGoal), withCardio(cardioBlock, cardioGoal), withSets(blockA))
		saved := checkConcurrentCreation(t, handler, planRequest("planner", csrf, input), planRequest("planner", csrf, input))
		changed := strings.Replace(input, "5000", "6000", 1)
		checkContract(t, router, handler, planRequest("planner", csrf, changed), 409)
		var plan struct{ ID string }
		if err := json.Unmarshal(saved.Body.Bytes(), &plan); err != nil {
			t.Fatal(err)
		}
		got := checkContract(t, router, handler, getPlanRequest("planner", plan.ID), 200)
		if got.Body.String() != saved.Body.String() || !strings.Contains(got.Body.String(), setGoal) ||
			!strings.Contains(got.Body.String(), cardioGoal) || !strings.Contains(got.Body.String(), emptyGoal) {
			t.Fatal("lost plan goals", got.Body)
		}
		checkContract(t, router, handler, getPlanRequest("other", plan.ID), 404)
		checkContract(t, router, handler, getPlanRequest("phone", workout.ID), 404)
		checkContract(t, router, handler, workoutRequest("planner", "", ""), 204)
		month := checkContract(t, router, handler, calendarRequest("planner", "month=2096-02"), 200)
		if !strings.Contains(month.Body.String(), `"exercises":["Приседания","Бег","Приседания"]`) {
			t.Fatal("wrong plan summary", month.Body)
		}
		checkRows := func(sets, cardio int) {
			t.Helper()
			var goals, runs, actualSets, actualRuns int
			err := db.QueryRow(ctx, `SELECT
				(SELECT count(*) FROM workouts.plan_set_goals WHERE workout_id=$1),
				(SELECT count(*) FROM workouts.plan_cardio_goals WHERE workout_id=$1),
				(SELECT count(*) FROM workouts.workout_sets WHERE workout_id=$1),
				(SELECT count(*) FROM workouts.workout_cardio_results WHERE workout_id=$1)`,
				plan.ID).Scan(&goals, &runs, &actualSets, &actualRuns)
			if err != nil || goals != sets || runs != cardio || actualSets != 0 || actualRuns != 0 {
				t.Fatal("unexpected goals or results", goals, runs, actualSets, actualRuns, err)
			}
		}
		checkRows(2, 1)
		checkContract(t, router, handler, updatePlanRequest("other", foreign, plan.ID, editBody), 404)
		checkContract(t, router, handler, deletePlanRequest("other", foreign, plan.ID, "1"), 404)
		checkContract(t, router, handler, deleteSummaryRequest("planner", csrf, plan.ID, "1"), 404)
		checkContract(t, router, handler, deleteSummaryRequest("phone", phone, workout.ID, "1"), 404)
		checkContract(t, router, handler, updatePlanRequest("phone", phone, workout.ID, editBody), 404)
		checkContract(t, router, handler, deletePlanRequest("phone", phone, workout.ID, "1"), 404)
		edit := func(blocks ...string) string {
			return strings.Replace(editBody, "[]", "["+strings.Join(blocks, ",")+"]", 1)
		}
		invalid := edit(withSets(strings.Replace(blockA, `"exerciseId":"1"`, `"exerciseId":"999999"`, 1)))
		checkContract(t, router, handler, updatePlanRequest("planner", csrf, plan.ID, invalid), 400)
		if checkContract(t, router, handler, getPlanRequest("planner", plan.ID), 200).Body.String() != saved.Body.String() {
			t.Fatal("failed edit changed the plan")
		}
		body := edit(withCardio(cardioBlock, cardioGoal), withSets(blockB, emptyGoal, setGoal))
		updated := checkContract(t, router, handler, updatePlanRequest("planner", csrf, plan.ID, body), 200)
		if got := checkContract(t, router, handler, getPlanRequest("planner", plan.ID), 200); got.Body.String() != updated.Body.String() || !strings.Contains(got.Body.String(), emptyGoal+","+setGoal) || strings.Index(got.Body.String(), cardioGoal) > strings.Index(got.Body.String(), emptyGoal) {
			t.Fatal("moved plan lost order or goals", got.Body)
		}
		checkRows(2, 1)
		checkContract(t, router, handler, deletePlanRequest("planner", csrf, plan.ID, "1"), 409)
		checkContract(t, router, handler, deletePlanRequest("planner", csrf, plan.ID, "2"), 204)
		checkRows(0, 0)
	})
	t.Run("edit archived blocks and race delete with update", func(t *testing.T) {
		id := user("edit-plans@example.com")
		defer db.Exec(ctx, "DELETE FROM identity.users WHERE id=$1", id)
		csrf := login(id, "edit")
		cat := exercisepg.Catalog{DB: db, Workouts: store}
		item, _, err := cat.Insert(ctx, id, catalog.Draft{Name: "Мой бег", Type: catalog.Cardio})
		if err != nil {
			t.Fatal(err)
		}
		block := strings.Replace(cardioBlock, `"33"`, `"`+strconv.FormatInt(item.ID, 10)+`"`, 1)
		created := checkContract(t, router, handler, planRequest("edit", csrf, planWith(withCardio(block, cardioGoal))), 201)
		var plan struct{ ID string }
		if err := json.Unmarshal(created.Body.Bytes(), &plan); err != nil {
			t.Fatal(err)
		}
		if err := cat.Archive(ctx, id, item.ID); err != nil {
			t.Fatal(err)
		}
		body := strings.Replace(editBody, "[]", "["+withCardio(block, strings.Replace(cardioGoal, "5000", "6000", 1))+"]", 1)
		checkContract(t, router, handler, updatePlanRequest("edit", csrf, plan.ID, strings.Replace(body, "10000000-", "10000001-", 1)), 400)
		checkContract(t, router, handler, updatePlanRequest("edit", csrf, plan.ID, body), 200)
		ready := make(chan struct{})
		out := make(chan int, 2)
		for _, req := range []*http.Request{updatePlanRequest("edit", csrf, plan.ID, strings.Replace(editBody, `"version":1`, `"version":2`, 1)), deletePlanRequest("edit", csrf, plan.ID, "2")} {
			go func() {
				w := httptest.NewRecorder()
				<-ready
				handler.ServeHTTP(w, req)
				out <- w.Code
			}()
		}
		close(ready)
		statuses := map[int]bool{<-out: true, <-out: true}
		if statuses[200] && statuses[409] {
			checkContract(t, router, handler, deletePlanRequest("edit", csrf, plan.ID, "3"), 204)
		} else if !statuses[204] || !statuses[404] {
			t.Fatal("expected one winner", statuses)
		}
		checkContract(t, router, handler, getPlanRequest("edit", plan.ID), 404)
	})
	backdated := checkContract(t, router, handler, workoutRequest("other", foreign, `{"utcOffsetMinutes":0,"date":"2024-02-29"}`), 201)
	if !strings.Contains(backdated.Body.String(), `"date":"2024-02-29"`) || active("other", 200) != backdated.Body.String() {
		t.Fatal("selected date not persisted", backdated.Body)
	}
	if active("other", 200) == first.Body.String() || active("phone", 200) != first.Body.String() {
		t.Fatal("accounts share workouts")
	}
	if workout.Name != "" || workout.Notes != "" || workout.Version != 1 {
		t.Fatal("unexpected initial details", first.Body)
	}
	const phoneBody = `{"name":"Ноги","date":"2024-02-29","notes":"Зал","version":1}`
	const desktopBody = `{"name":"Верх","date":"2024-03-01","notes":"Дома","version":1}`
	checkContract(t, router, handler, detailsRequest("other", foreign, workout.ID, phoneBody), 404)
	ready := make(chan struct{})
	responses := make(chan *httptest.ResponseRecorder, 2)
	for _, req := range []*http.Request{
		detailsRequest("phone", phone, workout.ID, phoneBody),
		detailsRequest("desktop", desktop, workout.ID, desktopBody),
	} {
		go func() {
			w := httptest.NewRecorder()
			<-ready
			handler.ServeHTTP(w, req)
			responses <- w
		}()
	}
	close(ready)
	saved, conflict := <-responses, <-responses
	if saved.Code == 409 {
		saved, conflict = conflict, saved
	}
	if saved.Code != 200 || conflict.Code != 409 || !strings.Contains(conflict.Body.String(), strings.TrimSpace(saved.Body.String())) {
		t.Fatalf("concurrent saves: %d %s and %d %s", saved.Code, saved.Body, conflict.Code, conflict.Body)
	}
	var result struct {
		Name, Notes, Date string
		Version           int
		StartedAt         time.Time
	}
	if err := json.Unmarshal(saved.Body.Bytes(), &result); err != nil {
		t.Fatal(err)
	}
	if result.Version != 2 || result.StartedAt != workout.StartedAt ||
		!(result.Name == "Ноги" && result.Notes == "Зал" && result.Date == "2024-02-29" ||
			result.Name == "Верх" && result.Notes == "Дома" && result.Date == "2024-03-01") {
		t.Fatal("inconsistent result", saved.Body)
	}
	if active("desktop", 200) != saved.Body.String() ||
		checkContract(t, router, handler, workoutRequest("phone", phone, `{"utcOffsetMinutes":0}`), 200).Body.String() != saved.Body.String() {
		t.Fatal("reopening lost edits")
	}
	// A personal exercise can appear multiple times, but only in its owner's workout.
	catalogStore := exercisepg.Catalog{DB: db, Workouts: store}
	item, created, err := catalogStore.Insert(ctx, owner, catalog.Draft{Name: "Бег по лестнице", Type: catalog.Cardio})
	if err != nil || !created {
		t.Fatal(err)
	}
	personal := strconv.FormatInt(item.ID, 10)
	asPersonal := func(block string) string {
		return strings.Replace(block, `"exerciseId":"1"`, `"exerciseId":"`+personal+`"`, 1)
	}
	a, b := asPersonal(blockA), asPersonal(blockB)
	c := strings.Replace(blockA, "8000-000000000001", "8000-000000000003", 1)
	outsider := user("workout-c@example.com")
	defer db.Exec(ctx, "DELETE FROM identity.users WHERE id=$1", outsider)
	outsiderCSRF := login(outsider, "outsider")
	const prefix = `{"utcOffsetMinutes":0,"exercises":[`
	checkContract(t, router, handler, workoutRequest("outsider", outsiderCSRF, prefix+a+`]}`), 400)
	active("outsider", 204)
	archived, ok, err := catalogStore.Insert(ctx, outsider, catalog.Draft{Name: "Растяжка у стены", Type: catalog.Cardio})
	if err != nil || !ok {
		t.Fatal("missing personal exercise", err)
	}
	if err := catalogStore.Archive(ctx, outsider, archived.ID); err != nil {
		t.Fatal(err)
	}
	archivedBlock := strings.Replace(blockA, `"exerciseId":"1"`, `"exerciseId":"`+strconv.FormatInt(archived.ID, 10)+`"`, 1)
	checkContract(t, router, handler, workoutRequest("outsider", outsiderCSRF, prefix+archivedBlock+`]}`), 400)
	active("outsider", 204)
	cardio := strings.Replace(blockA, `"exerciseId":"1"`, `"exerciseId":"33"`, 1)
	checkContract(t, router, handler, workoutRequest("outsider", outsiderCSRF, prefix+withSets(cardio, blankSet)+`]}`), 400)
	active("outsider", 204)
	startBlocks := withSets(blockB, bodyweightSet) + "," + withSets(blockA, fullSet, blankSet)
	fresh := checkContract(t, router, handler, workoutRequest("outsider", outsiderCSRF, prefix+startBlocks+`]}`), 201)
	if strings.Count(fresh.Body.String(), `"isBodyweight":true`) != 2 {
		t.Fatal("expected bodyweight squats in both blocks", fresh.Body)
	}
	if active("outsider", 200) != fresh.Body.String() || strings.Count(fresh.Body.String(), `"exercise":`) != 2 ||
		!strings.Contains(fresh.Body.String(), `"sets":[`+fullSet+","+blankSet+`]`) || !strings.Contains(fresh.Body.String(), bodyweightSet) {
		t.Fatal("initial exercises and sets not saved", fresh.Body)
	}
	var outsiderWorkout struct{ ID string }
	if err := json.Unmarshal(fresh.Body.Bytes(), &outsiderWorkout); err != nil {
		t.Fatal(err)
	}
	updateSets := func(body string, status int) string {
		t.Helper()
		return checkContract(t, router, handler, exerciseListRequest("outsider", outsiderCSRF, outsiderWorkout.ID, body), status).Body.String()
	}
	mark := `{"version":1,"exercises":[` + strings.Replace(startBlocks, bodyweightSet, completedSet, 1) + `]}`
	checkContract(t, router, handler, exerciseListRequest("phone", phone, outsiderWorkout.ID, mark), 404)
	marked := updateSets(mark, 200)
	if !strings.Contains(marked, completedSet) || active("outsider", 200) != marked ||
		!strings.Contains(updateSets(mark, 409), strings.TrimSpace(marked)) {
		t.Fatal("completion missing after reload or conflict", marked)
	}
	// Legacy clients may omit either the entire list or just the completion flag.
	legacySet := strings.Replace(bodyweightSet, `,"completed":false`, "", 1)
	legacy := `{"version":2,"exercises":[` + blockA + "," + withSets(blockB, legacySet) + `]}`
	preserved := updateSets(legacy, 200)
	if active("outsider", 200) != preserved || !strings.Contains(preserved, `"sets":[`+fullSet+","+blankSet+`]`) ||
		!strings.Contains(preserved, completedSet) || strings.Index(preserved, fullSet) > strings.Index(preserved, completedSet) {
		t.Fatal("reordering lost or moved sets", preserved)
	}
	cleared := strings.Replace(legacySet, `"reps":10`, `"reps":null`, 1)
	unmarked := updateSets(`{"version":3,"exercises":[`+blockA+","+withSets(blockB, cleared)+`]}`, 200)
	if !strings.Contains(unmarked, strings.Replace(bodyweightSet, `"reps":10`, `"reps":null`, 1)) || active("outsider", 200) != unmarked {
		t.Fatal("clearing repetitions must also clear the mark", unmarked)
	}
	edited := strings.Replace(fullSet, "62750", "0", 1)
	newList := `{"version":4,"exercises":[` + withSets(blockA, edited) + "," + withSets(blockB) + `]}`
	afterEdit := updateSets(newList, 200)
	if !strings.Contains(afterEdit, `"sets":[`+edited+`]`) || !strings.Contains(afterEdit, `"sets":[]`) ||
		active("outsider", 200) != afterEdit || !strings.Contains(updateSets(newList, 409), strings.TrimSpace(afterEdit)) {
		t.Fatal("wrong sets after editing or retry", afterEdit)
	}
	updateSets(`{"version":5,"exercises":[]}`, 200)
	recreated := updateSets(`{"version":6,"exercises":[`+blockA+`]}`, 200)
	if !strings.Contains(recreated, `"sets":[]`) {
		t.Fatal("removed block still has sets", recreated)
	}
	save := func(body string, status int) string {
		t.Helper()
		return checkContract(t, router, handler, exerciseListRequest("phone", phone, workout.ID, body), status).Body.String()
	}
	const empty = `{"version":2,"exercises":[]}`
	checkContract(t, router, handler, exerciseListRequest("other", foreign, workout.ID, empty), 404)
	save(`{"version":2,"exercises":[`+withSets(a, blankSet)+`]}`, 400)
	mixed := save(`{"version":2,"exercises":[`+a+","+withSets(c, bodyweightSet)+","+b+`]}`, 200)
	if strings.Count(mixed, item.Name) != 2 || active("desktop", 200) != mixed || !strings.Contains(mixed, `"version":3`) {
		t.Fatal(mixed)
	}
	save(empty, 409)
	save(`{"version":3,"exercises":[`+blockA+`]}`, 400)
	if active("desktop", 200) != mixed {
		t.Fatal("invalid reassignment changed the list")
	}
	ordered := save(`{"version":3,"exercises":[`+b+","+a+","+c+`]}`, 200)
	if strings.Index(ordered, "8000-000000000002") >= strings.Index(ordered, "8000-000000000001") || active("desktop", 200) != ordered {
		t.Fatal(ordered)
	}
	// A conversion removes sets from every occurrence, sharing a transaction
	// with the catalog update. A failed rename must preserve all results.
	strength := catalog.Draft{Name: "Подъём на ступеньку", Type: catalog.Strength, MuscleGroup: new(catalog.Legs)}
	t.Run("plan goals survive catalog changes", func(t *testing.T) {
		athlete := user("plan-catalog@example.com")
		defer db.Exec(ctx, "DELETE FROM identity.users WHERE id=$1", athlete)
		csrf := login(athlete, "author")
		run := catalog.Draft{Name: "Бег на месте", Type: catalog.Cardio}
		personal, created, err := catalogStore.Insert(ctx, athlete, run)
		if err != nil || !created {
			t.Fatal(err)
		}
		block := strings.Replace(blockA, `"exerciseId":"1"`, `"exerciseId":"`+strconv.FormatInt(personal.ID, 10)+`"`, 1)
		const blank = `{"durationMinutes":null,"distanceMeters":null}`
		body := planWith(withCardio(block, blank))
		otherBody := strings.Replace(body, "9d29ef50", "9d29ef99", 1)
		checkContract(t, router, handler, planRequest("other", foreign, otherBody), 400)
		saved := checkContract(t, router, handler, planRequest("author", csrf, body), 201)
		var plan struct{ ID string }
		if err := json.Unmarshal(saved.Body.Bytes(), &plan); err != nil {
			t.Fatal(err)
		}
		if _, err := catalogStore.Update(ctx, athlete, personal.ID, strength); err != nil {
			t.Fatal(err)
		}
		converted := checkContract(t, router, handler, planRequest("author", csrf, body), 200)
		if !strings.Contains(converted.Body.String(), blank) {
			t.Fatal("empty cardio block changed type", converted.Body)
		}
		second := strings.Replace(planWith(withSets(block)), "9d29ef50", "9d29ef51", 1)
		checkContract(t, router, handler, planRequest("author", csrf, second), 201)
		if _, err := catalogStore.Update(ctx, athlete, personal.ID, catalog.Draft{Name: "Разминка", Type: catalog.Cardio}); err != nil {
			t.Fatal(err)
		}
		if err := catalogStore.Archive(ctx, athlete, personal.ID); err != nil {
			t.Fatal(err)
		}
		checkContract(t, router, handler, planRequest("author", csrf, otherBody), 400)
		emptySets := checkContract(t, router, handler, planRequest("author", csrf, second), 200)
		if !strings.Contains(emptySets.Body.String(), `"sets":[]`) {
			t.Fatal("empty strength block changed type", emptySets.Body)
		}
		got := checkContract(t, router, handler, getPlanRequest("author", plan.ID), 200)
		retry := checkContract(t, router, handler, planRequest("author", csrf, body), 200)
		if got.Body.String() != retry.Body.String() || !strings.Contains(got.Body.String(), blank) ||
			!strings.Contains(got.Body.String(), "Разминка") {
			t.Fatal("lost original cardio or current label", got.Body)
		}
	})
	if _, err := catalogStore.Update(ctx, owner, item.ID, strength); err != nil {
		t.Fatal(err)
	}
	withResults := save(`{"version":4,"exercises":[`+withSets(b, fullSet)+","+withSets(a, fullSet, blankSet)+","+c+`]}`, 200)
	if _, err := catalogStore.Update(ctx, owner, item.ID, catalog.Draft{Name: "Бег", Type: catalog.Cardio}); !errors.Is(err, catalog.ErrExerciseExists) {
		t.Fatal("expected a name conflict", err)
	}
	if active("phone", 200) != withResults {
		t.Fatal("failed conversion changed the workout")
	}
	if _, err := catalogStore.Update(ctx, owner, item.ID, catalog.Draft{Name: "Спринт", Type: catalog.Cardio}); err != nil {
		t.Fatal(err)
	}
	converted := active("phone", 200)
	if strings.Count(converted, "Спринт") != 2 || strings.Count(converted, `"sets":[]`) != 2 ||
		!strings.Contains(converted, bodyweightSet) || !strings.Contains(converted, `"version":6`) {
		t.Fatal("conversion did not preserve unrelated results", converted)
	}
	// Archiving preserves the full workout, including repeated blocks, marks and version.
	if _, err := catalogStore.Update(ctx, owner, item.ID, strength); err != nil {
		t.Fatal(err)
	}
	beforeArchive := save(`{"version":6,"exercises":[`+withSets(b, completedSet)+","+withSets(a, fullSet, blankSet)+","+c+`]}`, 200)
	if err := catalogStore.Archive(ctx, owner, item.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := catalogStore.Update(ctx, owner, item.ID, catalog.Draft{Name: "Спринт", Type: catalog.Cardio}); !errors.Is(err, catalog.ErrExerciseNotFound) {
		t.Fatal("archived exercise was editable", err)
	}
	if active("phone", 200) != beforeArchive {
		t.Fatal("archiving changed the workout")
	}
	// A new block with the same archived exercise is forbidden, even alongside a retained block.
	newBlock := strings.Replace(a, "8000-000000000001", "8000-000000000004", 1)
	save(`{"version":7,"exercises":[`+a+","+newBlock+`]}`, 400)
	if active("desktop", 200) != beforeArchive {
		t.Fatal("a rejected addition changed the workout")
	}
	moved := save(`{"version":7,"exercises":[`+withSets(a, edited)+","+b+","+c+`]}`, 200)
	if active("desktop", 200) != moved || !strings.Contains(moved, edited) || !strings.Contains(moved, completedSet) ||
		strings.Index(moved, edited) > strings.Index(moved, completedSet) {
		t.Fatal("editing archived blocks lost results", moved)
	}
	save(`{"version":8,"exercises":[]}`, 200)
	save(`{"version":9,"exercises":[`+a+`]}`, 400)
	if !strings.Contains(active("desktop", 200), `"exercises":[]`) {
		t.Fatal("removed archived block was restored")
	}

	// A simultaneous PUT either saves the new block before archiving or rejects it afterwards.
	item, created, err = catalogStore.Insert(ctx, owner, catalog.Draft{Name: "Заминка", Type: catalog.Cardio})
	if err != nil || !created {
		t.Fatal(err)
	}
	personal = strconv.FormatInt(item.ID, 10)
	pick := exerciseListRequest("phone", phone, workout.ID, `{"version":9,"exercises":[`+asPersonal(blockA)+`]}`)
	outcome := make(chan int, 1)
	go func() {
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, pick)
		outcome <- response.Code
	}()
	err = catalogStore.Archive(ctx, owner, item.ID)
	status := <-outcome
	afterRace := active("desktop", 200)
	if err != nil || (status != 200 && status != 400) || strings.Contains(afterRace, "Заминка") != (status == 200) {
		t.Fatalf("save/archive race: PUT %d, archive %v, workout %s", status, err, afterRace)
	}

	// Converting an exercise on another device must never leave strength
	// results attached to a cardio block, whichever write wins the lock.
	item, created, err = catalogStore.Insert(ctx, outsider, strength)
	if err != nil || !created {
		t.Fatal(err)
	}
	personal = strconv.FormatInt(item.ID, 10)
	withSet := `{"version":7,"exercises":[` + withSets(asPersonal(blockB), fullSet) + `]}`
	request := exerciseListRequest("outsider", outsiderCSRF, outsiderWorkout.ID, withSet)
	go func() {
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, request)
		outcome <- response.Code
	}()
	_, err = catalogStore.Update(ctx, outsider, item.ID, catalog.Draft{Name: "Спринт", Type: catalog.Cardio})
	status = <-outcome
	current := active("outsider", 200)
	if err != nil || (status != 200 && status != 400) || !strings.Contains(current, `"sets":[]`) || strings.Contains(current, fullSet) {
		t.Fatalf("save/conversion race: PUT %d, conversion %v, workout %s", status, err, current)
	}

	t.Run("cancellation", func(t *testing.T) {
		athlete := user("workout-cancellation@example.com")
		defer db.Exec(ctx, "DELETE FROM identity.users WHERE id=$1", athlete)
		csrf := login(athlete, "cancel")
		const first = `{"version":1}`
		const second = `{"version":2}`
		const done = `{"durationMinutes":20,"distanceMeters":null,"completed":true}`
		mixed := `{"version":1,"exercises":[` + withCardio(cardio, done) + "," + withSets(blockB, completedSet) + `]}`
		start := func() string {
			t.Helper()
			res := checkContract(t, router, handler, workoutRequest("cancel", csrf, `{"utcOffsetMinutes":0}`), 201)
			var started struct{ ID string }
			if err := json.Unmarshal(res.Body.Bytes(), &started); err != nil {
				t.Fatal(err)
			}
			return started.ID
		}
		cancel := func(id, body string) *http.Request {
			return cancellationRequest("cancel", csrf, id, body)
		}
		empty := start()
		checkContract(t, router, handler, cancel(empty, first), 204)
		active("cancel", 204)
		id := start()
		checkContract(t, router, handler, exerciseListRequest("cancel", csrf, id, mixed), 200)
		checkContract(t, router, handler, cancellationRequest("other", foreign, id, second), 404)
		got := checkContract(t, router, handler, cancel(id, first), 409)
		if !strings.Contains(got.Body.String(), done) || !strings.Contains(got.Body.String(), completedSet) {
			t.Fatal("incomplete workout in conflict", got.Body)
		}
		checkContract(t, router, handler, cancel(id, second), 204)
		active("cancel", 204)
		var retained bool
		err := db.QueryRow(ctx, `SELECT EXISTS (
			SELECT FROM workouts.workouts WHERE id=$1
			UNION ALL SELECT FROM workouts.workout_exercises WHERE workout_id=$1
			UNION ALL SELECT FROM workouts.workout_sets WHERE workout_id=$1
			UNION ALL SELECT FROM workouts.workout_cardio_results WHERE workout_id=$1
		)`, id).Scan(&retained)
		if err != nil || retained {
			t.Fatal("cancelled workout or results retained", err)
		}

		next := start()
		checkContract(t, router, handler, cancel(id, second), 404)
		checkContract(t, router, handler, exerciseListRequest("cancel", csrf, next, mixed), 200)
		ready := make(chan struct{})
		for _, req := range []*http.Request{cancel(next, second), completionRequest("cancel", csrf, next, second)} {
			go func() {
				w := httptest.NewRecorder()
				<-ready
				handler.ServeHTTP(w, req)
				responses <- w
			}()
		}
		close(ready)
		a, b := <-responses, <-responses
		if a.Code == 404 {
			a, b = b, a
		}
		if (a.Code != 204 && a.Code != 200) || b.Code != 404 {
			t.Fatalf("concurrent cancellation and completion: %d %d", a.Code, b.Code)
		}
		active("cancel", 204)
		checkContract(t, router, handler, cancel(next, second), 404)
	})

	t.Run("summary volume counts only completed strength sets", func(t *testing.T) {
		athlete := user("workout-volume@example.com")
		defer db.Exec(ctx, "DELETE FROM identity.users WHERE id=$1", athlete)
		const token = "volume"
		csrf := login(athlete, token)
		bench := strings.Replace(blockB, `"exerciseId":"1"`, `"exerciseId":"18"`, 1)
		const first = `{"id":"20000000-0000-4000-8000-000000000002","weightGrams":60000,"reps":10,"completed":true}`
		const second = `{"id":"20000000-0000-4000-8000-000000000003","weightGrams":70000,"reps":8,"completed":true}`
		run := withCardio(cardio, `{"durationMinutes":20,"distanceMeters":3200,"completed":true}`)
		start := checkContract(t, router, handler, workoutRequest(token, csrf, `{"utcOffsetMinutes":0}`), 201)
		var workout struct{ ID string }
		if err := json.Unmarshal(start.Body.Bytes(), &workout); err != nil {
			t.Fatal(err)
		}
		body := `{"version":1,"exercises":[` + withSets(bench, first, second, fullSet) + "," + run + `]}`
		checkContract(t, router, handler, exerciseListRequest(token, csrf, workout.ID, body), 200)
		checkContract(t, router, handler, completionRequest(token, csrf, workout.ID, `{"version":2}`), 200)
		got := checkContract(t, router, handler, summaryRequest(token, workout.ID), 200).Body.String()
		if !strings.Contains(got, `"volume":{"grams":"1160000","countedSets":2,"completedSets":2,"skippedSets":1}`) {
			t.Fatal("expected 1 160 kg from two sets", got)
		}
		if !strings.Contains(got, `"volumeGramsBySet":{"1":"600000","2":"560000"}`) {
			t.Fatal("expected a breakdown for the completed sets", got)
		}
		const edit = `{"version":3,"utcOffsetMinutes":0,"name":"","date":"2024-02-29","notes":"","exercises":[
			{"position":1,"sets":[{"number":1,"weightGrams":60000,"reps":10},{"number":2,"weightGrams":null,"reps":8}]},
			{"position":2,"cardio":{"durationMinutes":20,"distanceMeters":3200}}
		]}`
		partial := checkContract(t, router, handler, editSummaryRequest(token, csrf, workout.ID, edit), 200)
		if !strings.Contains(partial.Body.String(), `"volume":{"grams":"600000","countedSets":1,"completedSets":2,"skippedSets":1}`) {
			t.Fatal("expected partial volume after removing one weight", partial.Body)
		}
		clear := strings.NewReplacer(`"version":3`, `"version":4`, "60000", "null").Replace(edit)
		empty := checkContract(t, router, handler, editSummaryRequest(token, csrf, workout.ID, clear), 200)
		if !strings.Contains(empty.Body.String(), `"volume":{"grams":null,"countedSets":0,"completedSets":2,"skippedSets":1}`) {
			t.Fatal("missing weights must not appear as zero volume", empty.Body)
		}
	})

	t.Run("summary", func(t *testing.T) {
		athlete := user("workout-summary@example.com")
		defer db.Exec(ctx, "DELETE FROM identity.users WHERE id=$1", athlete)
		csrf := login(athlete, "summary")
		start := func() string {
			t.Helper()
			resp := checkContract(t, router, handler, workoutRequest("summary", csrf, `{"utcOffsetMinutes":0}`), 201)
			var started struct{ ID string }
			if err := json.Unmarshal(resp.Body.Bytes(), &started); err != nil {
				t.Fatal(err)
			}
			return started.ID
		}
		get := func(id string) string {
			t.Helper()
			return checkContract(t, router, handler, summaryRequest("summary", id), 200).Body.String()
		}
		run, created, err := catalogStore.Insert(ctx, athlete, catalog.Draft{Name: "Интервалы", Type: catalog.Cardio})
		if err != nil || !created {
			t.Fatal("cannot create exercise", err)
		}
		personalRun := strings.Replace(blockA, `"exerciseId":"1"`, `"exerciseId":"`+strconv.FormatInt(run.ID, 10)+`"`, 1)
		const done = `{"durationMinutes":21,"distanceMeters":3025,"completed":true}`
		skipped := strings.Replace(cardio, "8000-000000000001", "8000-000000000004", 1)
		results := strings.Join([]string{
			withCardio(personalRun, done), withSets(blockB, fullSet, completedSet),
			withCardio(skipped, strings.Replace(done, "true", "false", 1)), withSets(c, completedSet),
		}, ",")
		id := start()
		checkContract(t, router, handler, summaryRequest("summary", id), 404)
		const details = `{"name":"Ноги","date":"2024-02-29","notes":"Зал\nЛёгкий бег","version":1}`
		checkContract(t, router, handler, detailsRequest("summary", csrf, id, details), 200)
		checkContract(t, router, handler, exerciseListRequest("summary", csrf, id, `{"version":2,"exercises":[`+results+`]}`), 200)
		confirmation := checkContract(t, router, handler, completionRequest("summary", csrf, id, `{"version":3}`), 200).Body.String()
		checkContract(t, router, handler, summaryRequest("other", id), 404)
		got := get(id)
		checkNoWorkoutDuration(t, got)
		for _, want := range []string{`"isFirstWorkout":true`, `"name":"Ноги"`, `"date":"2024-02-29"`,
			`"volume":{"grams":"0","countedSets":2,"completedSets":2,"skippedSets":1}`,
			`"status":"completed"`, `"notes":"Зал\nЛёгкий бег"`,
			`"durationMinutes":21`, `"distanceMeters":3025`, `"number":2,"weightGrams":null,"reps":10`, `"position":4`} {
			if !strings.Contains(got, want) {
				t.Fatalf("missing %s in %s", want, got)
			}
		}
		if strings.Count(got, `"position":`) != 3 || strings.Contains(got, "62750") || strings.Contains(got, `"position":3`) ||
			strings.Index(got, `"position":2`) < strings.Index(got, `"position":1`) {
			t.Fatal("unexpected exercise order or unmarked results", got)
		}
		if _, err := catalogStore.Update(ctx, athlete, run.ID, strength); err != nil {
			t.Fatal(err)
		}
		if err := catalogStore.Archive(ctx, athlete, run.ID); err != nil {
			t.Fatal(err)
		}
		second := start()
		body := `{"version":1,"exercises":[` + withSets(blockB, completedSet) + `]}`
		checkContract(t, router, handler, exerciseListRequest("summary", csrf, second, body), 200)
		checkContract(t, router, handler, completionRequest("summary", csrf, second, `{"version":2}`), 200)
		if !strings.Contains(get(second), `"notes":""`) {
			t.Fatal("expected empty notes")
		}
		if !strings.Contains(get(second), `"isFirstWorkout":false`) || !strings.Contains(get(id), `"isFirstWorkout":true`) ||
			!strings.Contains(get(id), `"durationMinutes":21`) {
			t.Fatal("lost the original cardio result or first workout")
		}
		t.Run("edit", func(t *testing.T) {
			const edit = `{"version":4,"utcOffsetMinutes":180,"name":"Интервалы","date":"2024-03-01","notes":"","exercises":[
				{"position":1,"cardio":{"durationMinutes":17,"distanceMeters":null}},
				{"position":2,"sets":[{"number":2,"weightGrams":62500,"reps":11}]},
				{"position":4,"sets":[{"number":1,"weightGrams":0,"reps":8}]}
			]}`
			put := func(body string, status int) string {
				t.Helper()
				return checkContract(t, router, handler, editSummaryRequest("summary", csrf, id, body), status).Body.String()
			}
			checkContract(t, router, handler, editSummaryRequest("other", foreign, id, edit), 404)
			checkContract(t, router, handler, editSummaryRequest("summary", "wrong", id, edit), 403)
			checkContract(t, router, handler, editSummaryRequest("expired", "", id, edit), 401)
			next := start()
			checkContract(t, router, handler, editSummaryRequest("summary", csrf, next, edit), 404)
			before := get(id)
			for _, change := range [][2]string{
				{"2024-03-01", "9999-12-31"}, {"2024-03-01", "2024-02-30"},
				{`"utcOffsetMinutes":180`, `"utcOffsetMinutes":841`},
				{`"position":4`, `"position":3`}, {`"position":4`, `"position":2`},
				{`"number":2`, `"number":1`}, {`"reps":8`, `"reps":0`},
				{`"weightGrams":0`, `"weightGrams":-1`}, {`"weightGrams":0,`, ""},
				{`"durationMinutes":17`, `"durationMinutes":null`},
				{`"distanceMeters":null`, `"distanceMeters":0`},
				{`"position":4`, `"completed":false,"position":4`},
				{`{"position":1,"cardio":{"durationMinutes":17,"distanceMeters":null}},`, ""},
			} {
				put(strings.Replace(edit, change[0], change[1], 1), 400)
			}
			if get(id) != before {
				t.Fatal("invalid edit partially changed the record")
			}
			saved := put(edit, 200)
			if get(id) != saved {
				t.Fatal("edited results did not persist")
			}
			for _, want := range []string{`"version":5`, `"date":"2024-03-01"`, `"name":"Интервалы"`, `"notes":""`,
				`"volume":{"grams":"687500","countedSets":2,"completedSets":2,"skippedSets":1}`,
				`"volumeGramsBySet":{"2":"687500"}`,
				`"durationMinutes":17,"distanceMeters":null`, `"number":2,"weightGrams":62500,"reps":11`,
				`"number":1,"weightGrams":0,"reps":8`, `"isFirstWorkout":true`} {
				if !strings.Contains(saved, want) {
					t.Fatalf("missing %s in %s", want, saved)
				}
			}
			if conflict := put(edit, 409); !strings.Contains(conflict, strings.TrimSpace(saved)) {
				t.Fatal("conflict missing the current summary", conflict)
			}
			month := func(month string) string {
				t.Helper()
				return checkContract(t, router, handler, calendarRequest("summary", "month="+month), 200).Body.String()
			}
			if !strings.Contains(month("2024-02"), `"completedCount":0`) || !strings.Contains(month("2024-03"), `"date":"2024-03-01"`) {
				t.Fatal("calendar did not move the workout")
			}
			updated := put(strings.NewReplacer(`"version":4`, `"version":5`, "2024-03-01", "2024-03-02", "62500", "null").Replace(edit), 200)
			replay := checkContract(t, router, handler, completionRequest("summary", csrf, id, `{"version":3}`), 200)
			if replay.Body.String() != confirmation || get(id) != updated {
				t.Fatal("completion retry changed the confirmation or the edited record")
			}
			checkNoWorkoutDuration(t, updated)
			checkContract(t, router, handler, completionRequest("summary", csrf, id, `{"version":5}`), 404)
		})
	})

	t.Run("time spent logging yesterday's run is not workout duration", func(t *testing.T) {
		athlete := user("backdated-run@example.com")
		defer db.Exec(ctx, "DELETE FROM identity.users WHERE id=$1", athlete)
		csrf := login(athlete, "past-phone")
		login(athlete, "past-desktop")
		// Still February 29 in UTC, already March 1 at the athlete's original offset.
		start := time.Date(2024, 3, 1, 0, 15, 0, 0, time.FixedZone("", 345*60))
		record, _, err := store.Start(ctx, athlete, domain.WorkoutStart{StartedAt: start, Date: "2024-02-29"}, nil)
		if err != nil {
			t.Fatal(err)
		}
		id := strconv.FormatInt(record.ID, 10)
		body := `{"version":1,"exercises":[` + withCardio(cardio, `{"durationMinutes":20,"distanceMeters":null,"completed":true}`) + `]}`
		checkContract(t, router, handler, exerciseListRequest("past-phone", csrf, id, body), 200)
		if _, _, err := store.Complete(ctx, athlete, record.ID, 2, start.Add(45*time.Minute)); err != nil {
			t.Fatal(err)
		}
		result := checkContract(t, router, handler, summaryRequest("past-desktop", id), 200).Body.String()
		checkNoWorkoutDuration(t, result)
		if !strings.Contains(result, `"durationMinutes":20`) {
			t.Fatal("missing recorded cardio duration", result)
		}
	})

	t.Run("duration across devices", func(t *testing.T) {
		athlete := user("workout-duration@example.com")
		defer db.Exec(ctx, "DELETE FROM identity.users WHERE id=$1", athlete)
		csrf := login(athlete, "duration-phone")
		login(athlete, "duration-desktop")
		start := time.Date(2026, 12, 18, 18, 0, 0, 0, time.FixedZone("", 3*3600))
		record, _, err := store.Start(ctx, athlete, domain.WorkoutStart{StartedAt: start, Date: "2026-12-18"}, nil)
		if err != nil {
			t.Fatal(err)
		}
		id := strconv.FormatInt(record.ID, 10)
		const stamp = `"startedAt":"2026-12-18T18:00:00+03:00"`
		home := checkContract(t, router, handler, overviewRequest("duration-desktop", "date=2026-12-18"), 200)
		if !strings.Contains(home.Body.String(), stamp) {
			t.Fatal("missing start on home screen", home.Body)
		}
		body := `{"version":1,"exercises":[` + withSets(blockB, completedSet) + `]}`
		checkContract(t, router, handler, exerciseListRequest("duration-phone", csrf, id, body), 200)
		if _, _, err := store.Complete(ctx, athlete, record.ID, 2, start.Add(45*time.Minute)); err != nil {
			t.Fatal(err)
		}
		checkTime := func(token string) {
			t.Helper()
			result := checkContract(t, router, handler, summaryRequest(token, id), 200).Body.String()
			if !strings.Contains(result, stamp) || !strings.Contains(result, `"durationSeconds":2700`) {
				t.Fatal("expected 45 minutes", result)
			}
		}
		checkTime("duration-phone")
		edit := `{"version":3,"utcOffsetMinutes":180,"name":"Зал","date":"2024-02-29","notes":"","exercises":[{"position":1,"sets":[{"number":1,"weightGrams":null,"reps":10}]}]}`
		checkContract(t, router, handler, editSummaryRequest("duration-phone", csrf, id, edit), 200)
		checkContract(t, router, handler, completionRequest("duration-phone", csrf, id, `{"version":2}`), 200)
		checkTime("duration-desktop")
	})

	t.Run("completion", func(t *testing.T) {
		athlete := user("workout-completion@example.com")
		defer db.Exec(ctx, "DELETE FROM identity.users WHERE id=$1", athlete)
		csrf := login(athlete, "finisher")
		start := checkContract(t, router, handler, workoutRequest("finisher", csrf, prefix+withSets(blockB, fullSet)+`]}`), 201)
		var started struct{ ID string }
		if err := json.Unmarshal(start.Body.Bytes(), &started); err != nil {
			t.Fatal(err)
		}
		finish := func(version string) *http.Request {
			return completionRequest("finisher", csrf, started.ID, `{"version":`+version+`}`)
		}
		checkContract(t, router, handler, finish("1"), 400)
		checkContract(t, router, handler, completionRequest("other", foreign, started.ID, `{"version":1}`), 404)
		checkContract(t, router, handler, detailsRequest("finisher", csrf, started.ID, phoneBody), 200)
		const done = `{"durationMinutes":20,"distanceMeters":null,"completed":true}`
		mixed := `{"version":2,"exercises":[` + withCardio(cardio, done) + "," + withSets(blockB, completedSet, fullSet) + `]}`
		checkContract(t, router, handler, exerciseListRequest("finisher", csrf, started.ID, mixed), 200)
		if got := checkContract(t, router, handler, finish("2"), 409); !strings.Contains(got.Body.String(), done) {
			t.Fatal("missing saved results", got.Body)
		}
		ready := make(chan struct{})
		for range 2 {
			go func() {
				w := httptest.NewRecorder()
				<-ready
				handler.ServeHTTP(w, finish("3"))
				responses <- w
			}()
		}
		close(ready)
		a, b := <-responses, <-responses
		if a.Code != 200 || b.Code != 200 || a.Body.String() != b.Body.String() ||
			!strings.Contains(a.Body.String(), `"version":4`) || !strings.Contains(a.Body.String(), `"date":"2024-02-29"`) {
			t.Fatalf("concurrent completions: %d %s, %d %s", a.Code, a.Body, b.Code, b.Body)
		}
		active("finisher", 204)
		checkContract(t, router, handler, getPlanRequest("finisher", started.ID), 404)
		checkContract(t, router, handler, finish("2"), 404)
		checkContract(t, router, handler, cancellationRequest("finisher", csrf, started.ID, `{"version":4}`), 404)
		checkContract(t, router, handler, completionRequest("other", foreign, started.ID, `{"version":3}`), 404)
		checkContract(t, router, handler, detailsRequest("finisher", csrf, started.ID, phoneBody), 404)
		checkContract(t, router, handler, exerciseListRequest("finisher", csrf, started.ID, mixed), 404)
		next := checkContract(t, router, handler, workoutRequest("finisher", csrf, `{"utcOffsetMinutes":0}`), 201)
		if retry := checkContract(t, router, handler, finish("3"), 200); retry.Body.String() != a.Body.String() ||
			active("finisher", 200) != next.Body.String() {
			t.Fatal("completion retry affected the new workout")
		}
		t.Run("delete completed workout", func(t *testing.T) {
			remove := func(version string, status int) string {
				t.Helper()
				req := deleteSummaryRequest("finisher", csrf, started.ID, version)
				return checkContract(t, router, handler, req, status).Body.String()
			}
			checkContract(t, router, handler, deleteSummaryRequest("other", foreign, started.ID, "4"), 404)
			current := checkContract(t, router, handler, summaryRequest("finisher", started.ID), 200)
			if conflict := remove("3", 409); !strings.Contains(conflict, strings.TrimSpace(current.Body.String())) {
				t.Fatal("delete conflict missing current summary", conflict)
			}
			remove("4", 204)
			remove("4", 404)
			checkContract(t, router, handler, summaryRequest("finisher", started.ID), 404)
			month := checkContract(t, router, handler, calendarRequest("finisher", "month=2024-02"), 200)
			if !strings.Contains(month.Body.String(), `"completedCount":0`) || active("finisher", 200) != next.Body.String() {
				t.Fatal("wrong calendar or active workout after deletion", month.Body)
			}
			var remaining bool
			err := db.QueryRow(ctx, `SELECT
				EXISTS (SELECT FROM workouts.workout_exercises WHERE workout_id=$1) OR
				EXISTS (SELECT FROM workouts.workout_sets WHERE workout_id=$1) OR
				EXISTS (SELECT FROM workouts.workout_cardio_results WHERE workout_id=$1)`,
				started.ID).Scan(&remaining)
			if err != nil || remaining {
				t.Fatal("workout results were not deleted", err)
			}
		})
	})

	t.Run("cardio", func(t *testing.T) {
		athlete := user("workout-cardio@example.com")
		defer db.Exec(ctx, "DELETE FROM identity.users WHERE id=$1", athlete)
		csrf := login(athlete, "runner")
		run, created, err := catalogStore.Insert(ctx, athlete, catalog.Draft{Name: "Интервалы", Type: catalog.Cardio})
		if err != nil || !created {
			t.Fatal("cannot create cardio", err)
		}
		personal = strconv.FormatInt(run.ID, 10)
		first, second := asPersonal(blockA), asPersonal(blockB)
		const partial = `{"durationMinutes":null,"distanceMeters":1,"completed":false}`
		const done = `{"durationMinutes":20,"distanceMeters":null,"completed":true}`
		const corrected = `{"durationMinutes":21,"distanceMeters":3025,"completed":true}`
		const blank = `{"durationMinutes":null,"distanceMeters":null,"completed":false}`
		body := prefix + withCardio(first, partial) + "," + second + "," + withSets(c, fullSet) + `]}`
		start := checkContract(t, router, handler, workoutRequest("runner", csrf, body), 201)
		var started struct{ ID string }
		if err := json.Unmarshal(start.Body.Bytes(), &started); err != nil || active("runner", 200) != start.Body.String() ||
			!strings.Contains(start.Body.String(), partial) || !strings.Contains(start.Body.String(), blank) {
			t.Fatal("missing initial results", err, start.Body)
		}
		put := func(version, list string, status int) string {
			t.Helper()
			req := exerciseListRequest("runner", csrf, started.ID, `{"version":`+version+`,"exercises":[`+list+`]}`)
			return checkContract(t, router, handler, req, status).Body.String()
		}
		put("1", withCardio(c, done), 400)
		marked := put("1", first+","+withCardio(second, done)+","+c, 200)
		if active("runner", 200) != marked || !strings.Contains(marked, done) ||
			!strings.Contains(put("1", first, 409), strings.TrimSpace(marked)) {
			t.Fatal("completion missing after reload or conflict", marked)
		}
		legacy := put("2", second+","+first+","+c, 200)
		if !strings.Contains(legacy, done) || !strings.Contains(legacy, partial) || strings.Index(legacy, done) > strings.Index(legacy, partial) {
			t.Fatal("reordering by an old client lost results", legacy)
		}
		edited := put("3", withCardio(second, corrected)+","+withCardio(first, blank)+","+c, 200)
		if active("runner", 200) != edited || !strings.Contains(edited, corrected) || !strings.Contains(edited, blank) {
			t.Fatal("editing or clearing results failed", edited)
		}
		put("4", first+","+c, 200)
		if got := put("5", first+","+second+","+c, 200); strings.Count(got, blank) != 2 {
			t.Fatal("results survived block removal", got)
		}
		put("6", withCardio(first, done)+","+withCardio(second, corrected)+","+c, 200)
		if _, err := catalogStore.Update(ctx, athlete, run.ID, catalog.Draft{Name: "Спринт", Type: catalog.Cardio}); err != nil {
			t.Fatal(err)
		}
		if got := active("runner", 200); !strings.Contains(got, done) || !strings.Contains(got, corrected) {
			t.Fatal("rename lost results", got)
		}
		if _, err := catalogStore.Update(ctx, athlete, run.ID, strength); err != nil {
			t.Fatal(err)
		}
		if got := active("runner", 200); strings.Contains(got, `"cardio"`) || !strings.Contains(got, fullSet) || !strings.Contains(got, `"version":8`) {
			t.Fatal("wrong results after conversion", got)
		}
	})
}

const blockA = `{"id":"10000000-0000-4000-8000-000000000001","exerciseId":"1"}`
const blockB = `{"id":"10000000-0000-4000-8000-000000000002","exerciseId":"1"}`

const fullSet = `{"id":"20000000-0000-4000-8000-000000000001","weightGrams":62750,"reps":8,"completed":false}`
const blankSet = `{"id":"20000000-0000-4000-8000-000000000002","weightGrams":null,"reps":null,"completed":false}`
const bodyweightSet = `{"id":"20000000-0000-4000-8000-000000000003","weightGrams":null,"reps":10,"completed":false}`

const completedSet = `{"id":"20000000-0000-4000-8000-000000000003","weightGrams":null,"reps":10,"completed":true}`

func withSets(block string, sets ...string) string {
	return strings.TrimSuffix(block, "}") + `,"sets":[` + strings.Join(sets, ",") + `]}`
}

func exerciseListRequest(token, csrf, id, body string) *http.Request {
	req := detailsRequest(token, csrf, id, body)
	req.URL.Path = "/api/v1/workouts/" + id + "/exercises"
	return req
}

func TestWorkoutExercisesContract(t *testing.T) {
	router := contractRouter(t)
	digest := sha256.Sum256([]byte("valid"))
	auth := application.Auth{Store: &authStore{session: digest[:]}}
	session, err := auth.Session(t.Context(), "valid")
	if err != nil {
		t.Fatal(err)
	}
	handler := workoutHandler(auth, &workoutStore{})
	check := func(req *http.Request, status int) string {
		t.Helper()
		return checkContract(t, router, handler, req, status).Body.String()
	}
	csrf := session.CSRFToken
	start := `{"utcOffsetMinutes":0,"exercises":[` + withSets(blockA, fullSet, blankSet, bodyweightSet) + `,` + blockB + `]}`
	check(workoutRequest("valid", csrf, `{"utcOffsetMinutes":0,"exercises":null}`), 400)
	check(workoutRequest("valid", csrf, strings.Replace(start, bodyweightSet, completedSet, 1)), 400)
	// A pre-completion client can prepare a set without sending the flag.
	first := check(workoutRequest("valid", csrf, strings.Replace(start, `,"completed":false`, "", 1)), 201)
	if strings.Count(first, `"exercise":`) != 2 || check(workoutRequest("valid", csrf, start), 200) != first {
		t.Fatal("two distinct occurrences must survive reopening", first)
	}
	if strings.Count(first, `"isBodyweight":true`) != 2 {
		t.Fatal("missing bodyweight labels", first)
	}
	if !strings.Contains(first, `"sets":[`+fullSet+","+blankSet+","+bodyweightSet+`]`) || !strings.Contains(first, `"sets":[]`) {
		t.Fatal("expected ordered results including empty and partial sets", first)
	}
	const id = "9007199254740993"
	const reorder = `{"version":1,"exercises":[` + blockB + `,` + blockA + `]}`
	check(exerciseListRequest("expired", "", id, reorder), 401)
	check(exerciseListRequest("valid", "wrong", id, reorder), 403)
	check(exerciseListRequest("valid", csrf, "1", reorder), 404)
	save := func(body string, status int) string {
		t.Helper()
		return check(exerciseListRequest("valid", csrf, id, body), status)
	}
	for _, bad := range []string{
		`{}`, `{"version":1,"exercises":null}`, `{"version":0,"exercises":[]}`,
		`{"version":1,"exercises":[null]}`, `{"version":1,"exercises":[],"ownerId":2}`,
		strings.Replace(reorder, blockA, blockB, 1), strings.Replace(reorder, "10000000-", "", 1),
		strings.Replace(reorder, "exerciseId", "ExerciseId", 1),
		strings.Replace(reorder, `"exerciseId":"1"`, `"exerciseId":"01"`, 1),
		strings.Replace(reorder, `"exerciseId":"1"`, `"exerciseId":1`, 1),
	} {
		save(bad, 400)
	}
	for _, bad := range []string{
		"null", fullSet + "," + fullSet, strings.Replace(fullSet, "20000000-", "", 1),
		strings.Replace(fullSet, "62750", "-1", 1), strings.Replace(fullSet, "62750", "2147483648", 1),
		strings.Replace(fullSet, "62750", "62.75", 1), strings.Replace(fullSet, ":8", ":0", 1),
		strings.Replace(fullSet, ":8", ":1.5", 1), strings.Replace(fullSet, ":8", `:"8"`, 1),
		strings.Replace(blankSet, `,"weightGrams":null`, "", 1), strings.Replace(blankSet, `,"reps":null`, "", 1),
		strings.Replace(blankSet, "false", "true", 1),
		strings.Replace(fullSet, "false", "null", 1), strings.Replace(fullSet, "false", `"true"`, 1),
		strings.Replace(fullSet, "completed", "Completed", 1),
		strings.Replace(fullSet, "reps", "Reps", 1), strings.Replace(fullSet, ":8", `:8,"done":true`, 1),
	} {
		save(strings.Replace(reorder, blockA, withSets(blockA, bad), 1), 400)
	}
	save(strings.Replace(reorder, blockA, strings.Replace(withSets(blockA), "[]", "null", 1), 1), 400)
	updated := save(strings.Replace(reorder, blockA, withSets(blockA, completedSet), 1), 200)
	if !strings.Contains(updated, completedSet) {
		t.Fatal("cannot mark a set without weight", updated)
	}
	if !strings.Contains(updated, `"version":2`) || strings.Index(updated, "8000-000000000002") >= strings.Index(updated, "8000-000000000001") {
		t.Fatal("wrong version or order", updated)
	}
	if !strings.Contains(save(reorder, 409), strings.TrimSpace(updated)) {
		t.Fatal("missing updated list in conflict")
	}
	if !strings.Contains(save(`{"version":2,"exercises":[]}`, 200), `"exercises":[]`) {
		t.Fatal("cannot clear list")
	}
}

func testBlocks(blocks []domain.Block) []domain.WorkoutExercise {
	var items []domain.WorkoutExercise
	for _, block := range blocks {
		if block.ExerciseID == 33 {
			items = append(items, domain.WorkoutExercise{
				ID: block.ID, Cardio: block.Cardio,
				Exercise: catalog.Exercise{ID: 33, Name: "Бег", Type: catalog.Cardio},
			})
			continue
		}
		items = append(items, domain.WorkoutExercise{
			ID: block.ID, Sets: block.Sets,
			Exercise: catalog.Exercise{ID: block.ExerciseID, Name: "Приседания", Type: catalog.Strength, MuscleGroup: new(catalog.Legs), IsBodyweight: true},
		})
	}
	return items
}

func (s *workoutStore) UpdateExercises(_ context.Context, _ int64, id int64, version int32, blocks []domain.Block) (domain.ActiveWorkout, bool, error) {
	if id != s.active.ID || version != s.active.Version {
		return domain.ActiveWorkout{}, false, nil
	}
	s.active.Exercises = testBlocks(blocks)
	s.active.Version++
	return s.active, true, nil
}

func withCardio(block, result string) string {
	return strings.TrimSuffix(block, "}") + `,"cardio":` + result + `}`
}

func TestWorkoutCardioContract(t *testing.T) {
	router := contractRouter(t)
	digest := sha256.Sum256([]byte("valid"))
	auth := application.Auth{Store: &authStore{session: digest[:]}}
	session, err := auth.Session(t.Context(), "valid")
	if err != nil {
		t.Fatal(err)
	}
	handler := workoutHandler(auth, &workoutStore{})
	csrf := session.CSRFToken
	block := strings.Replace(blockA, `"exerciseId":"1"`, `"exerciseId":"33"`, 1)
	const prepared = `{"durationMinutes":20,"distanceMeters":null,"completed":false}`
	const done = `{"durationMinutes":20,"distanceMeters":null,"completed":true}`
	start := func(value string, status int) string {
		t.Helper()
		return checkContract(t, router, handler, workoutRequest("valid", csrf,
			`{"utcOffsetMinutes":0,"exercises":[`+withCardio(block, value)+`]}`), status).Body.String()
	}
	start(done, 400)
	if got := start(prepared, 201); !strings.Contains(got, prepared) {
		t.Fatal("missing initial time", got)
	}
	save := func(value string, status int) string {
		t.Helper()
		return checkContract(t, router, handler, exerciseListRequest("valid", csrf, "9007199254740993",
			`{"version":1,"exercises":[`+withCardio(block, value)+`]}`), status).Body.String()
	}
	for _, bad := range []string{
		"null", "{}", strings.Replace(done, "20", "null", 1), strings.Replace(done, "20", "0", 1),
		strings.Replace(done, "20", "1.5", 1), strings.Replace(done, "null", "0", 1),
		strings.Replace(done, "null", "2147483648", 1), strings.Replace(done, "null", "-1", 1),
		strings.Replace(done, "true", "null", 1), strings.Replace(done, "completed", "Completed", 1),
		strings.Replace(done, `,"distanceMeters":null`, "", 1), strings.Replace(done, "true", `true,"extra":1`, 1),
	} {
		save(bad, 400)
	}
	if got := save(done, 200); !strings.Contains(got, done) {
		t.Fatal("cannot mark cardio without a distance", got)
	}
}

func completionRequest(token, csrf, id, body string) *http.Request {
	req := detailsRequest(token, csrf, id, body)
	req.URL.Path = "/api/v1/workouts/" + id + "/completion"
	return req
}

func TestWorkoutCompletionContract(t *testing.T) {
	router := contractRouter(t)
	digest := sha256.Sum256([]byte("valid"))
	auth := application.Auth{Store: &authStore{session: digest[:]}}
	session, err := auth.Session(t.Context(), "valid")
	if err != nil {
		t.Fatal(err)
	}
	store := &workoutStore{active: domain.ActiveWorkout{
		ID: 42, StartedAt: time.Now(), Details: domain.Details{Date: "2024-02-29", Version: 2},
	}}
	handler := workoutHandler(auth, store)
	const valid = `{"version":2}`
	check := func(body string, status int) string {
		t.Helper()
		return checkContract(t, router, handler, completionRequest("valid", session.CSRFToken, "42", body), status).Body.String()
	}
	checkContract(t, router, handler, completionRequest("expired", "", "42", valid), 401)
	checkContract(t, router, handler, completionRequest("valid", "bad", "42", valid), 403)
	checkContract(t, router, handler, completionRequest("valid", session.CSRFToken, "01", valid), 400)
	for _, body := range []string{`{}`, `null`, `{"version":null}`, `{"version":0}`, `{"version":2.5}`, `{"version":2,"date":"2024-02-28"}`} {
		check(body, 400)
	}
	if !strings.Contains(check(`{"version":1}`, 409), `"version":2`) {
		t.Fatal("expected current version in conflict")
	}
	check(valid, 400)
	store.active.Exercises = testBlocks([]domain.Block{{ID: "a", ExerciseID: 1, Sets: []domain.Set{{Reps: new(int32(12)), Completed: new(true)}}}})
	if got := check(valid, 200); !strings.Contains(got, `"date":"2024-02-29"`) || !strings.Contains(got, `"version":3`) {
		t.Fatal("missing confirmation", got)
	}
}

func (s *workoutStore) Complete(_ context.Context, _ int64, id int64, version int32, _ time.Time) (domain.Completion, *domain.ActiveWorkout, error) {
	if s.active.ID != id {
		return domain.Completion{}, nil, domain.ErrNotFound
	}
	return s.active.Complete(version)
}

func cancellationRequest(token, csrf, id, body string) *http.Request {
	req := detailsRequest(token, csrf, id, body)
	req.URL.Path = "/api/v1/workouts/" + id + "/cancellation"
	return req
}

func (s *workoutStore) Cancel(_ context.Context, _ int64, id int64, version int32) (domain.ActiveWorkout, error) {
	if s.err != nil {
		return domain.ActiveWorkout{}, s.err
	}
	if s.active.ID != id {
		return domain.ActiveWorkout{}, domain.ErrNotFound
	}
	if s.active.Version != version {
		return s.active, domain.ErrConflict
	}
	s.active = domain.ActiveWorkout{}
	return domain.ActiveWorkout{}, nil
}

func TestWorkoutCancellationContract(t *testing.T) {
	router := contractRouter(t)
	digest := sha256.Sum256([]byte("valid"))
	auth := application.Auth{Store: &authStore{session: digest[:]}}
	session, err := auth.Session(t.Context(), "valid")
	if err != nil {
		t.Fatal(err)
	}
	store := &workoutStore{active: domain.ActiveWorkout{
		ID: 42, StartedAt: time.Now(), Details: domain.Details{Date: "2024-02-29", Version: 2},
	}}
	handler := workoutHandler(auth, store)
	const valid = `{"version":2}`
	check := func(body string, status int) string {
		t.Helper()
		return checkContract(t, router, handler, cancellationRequest("valid", session.CSRFToken, "42", body), status).Body.String()
	}
	checkContract(t, router, handler, cancellationRequest("expired", "", "42", valid), 401)
	checkContract(t, router, handler, cancellationRequest("valid", "bad", "42", valid), 403)
	crossOrigin := cancellationRequest("valid", session.CSRFToken, "42", valid)
	crossOrigin.Header.Set("Origin", "https://other.test")
	checkContract(t, router, handler, crossOrigin, 403)
	checkContract(t, router, handler, cancellationRequest("valid", session.CSRFToken, "01", valid), 400)
	for _, body := range []string{`{}`, `null`, `{"version":null}`, `{"version":0}`, `{"version":2.5}`, `{"version":2,"ownerId":42}`} {
		check(body, 400)
	}
	if !strings.Contains(check(`{"version":1}`, 409), `"version":2`) {
		t.Fatal("expected current version in conflict")
	}
	store.err = errors.New("unavailable")
	check(valid, 503)
	store.err = nil
	check(valid, 204)
	check(valid, 404)
	checkContract(t, router, handler, workoutRequest("valid", "", ""), 204)
}

func checkNoWorkoutDuration(t *testing.T, summary string) {
	t.Helper()
	if strings.Contains(summary, `"durationSeconds"`) || strings.Contains(summary, `"startedAt"`) {
		t.Fatal("backdated workout includes time spent entering results", summary)
	}
}

func summaryRequest(token, id string) *http.Request {
	req := workoutRequest(token, "", "")
	req.URL.Path = "/api/v1/workouts/" + id + "/summary"
	return req
}

func deleteSummaryRequest(token, csrf, id, version string) *http.Request {
	req := summaryRequest(token, id)
	req.Method = "DELETE"
	req.Header.Set("Origin", workoutOrigin)
	req.Header.Set("X-CSRF-Token", csrf)
	req.URL.RawQuery = "version=" + version
	return req
}

func TestDeleteSummaryContract(t *testing.T) {
	router := contractRouter(t)
	digest := sha256.Sum256([]byte("valid"))
	auth := application.Auth{Store: &authStore{session: digest[:]}}
	session, err := auth.Session(t.Context(), "valid")
	if err != nil {
		t.Fatal(err)
	}
	store := &workoutStore{}
	handler := workoutHandler(auth, store)
	check := func(req *http.Request, status int) {
		t.Helper()
		checkContract(t, router, handler, req, status)
	}
	csrf := session.CSRFToken
	check(deleteSummaryRequest("expired", csrf, "42", "1"), 401)
	check(deleteSummaryRequest("valid", "wrong", "42", "1"), 403)
	foreign := deleteSummaryRequest("valid", csrf, "42", "1")
	foreign.Header.Set("Origin", "https://other.test")
	check(foreign, 403)
	check(deleteSummaryRequest("valid", csrf, "01", "1"), 400)
	for _, version := range []string{"", "0", "-1", "01", "1.5", "2147483648", "1&version=2"} {
		check(deleteSummaryRequest("valid", csrf, "42", version), 400)
	}
	check(deleteSummaryRequest("valid", csrf, "42", "1"), 404)
	store.err = errors.New("unavailable")
	check(deleteSummaryRequest("valid", csrf, "42", "1"), 503)
}

func historyRequest(token, id, query string) *http.Request {
	req := workoutRequest(token, "", "")
	req.URL.Path = "/api/v1/exercises/" + id + "/history"
	req.URL.RawQuery = query
	return req
}

func (s *workoutStore) ExerciseHistory(context.Context, int64, int64, bool) (domain.ExerciseHistory, error) {
	if s.err != nil {
		return domain.ExerciseHistory{}, s.err
	}
	return domain.ExerciseHistory{}, domain.ErrNotFound
}

func TestExerciseHistoryContract(t *testing.T) {
	router := contractRouter(t)
	digest := sha256.Sum256([]byte("valid"))
	auth := application.Auth{Store: &authStore{session: digest[:]}}
	store := &workoutStore{}
	handler := workoutHandler(auth, store)
	checkContract(t, router, handler, historyRequest("expired", "42", ""), 401)
	checkContract(t, router, handler, historyRequest("valid", "01", ""), 400)
	for _, query := range []string{"countOnly=", "countOnly=1", "countOnly=true&countOnly=false"} {
		checkContract(t, router, handler, historyRequest("valid", "42", query), 400)
	}
	checkContract(t, router, handler, historyRequest("valid", "42", ""), 404)
	store.err = errors.New("unavailable")
	checkContract(t, router, handler, historyRequest("valid", "42", "countOnly=true"), 503)
}

func TestWorkoutSummaryContract(t *testing.T) {
	router := contractRouter(t)
	digest := sha256.Sum256([]byte("valid"))
	auth := application.Auth{Store: &authStore{session: digest[:]}}
	store := &workoutStore{}
	handler := workoutHandler(auth, store)
	checkContract(t, router, handler, summaryRequest("expired", "42"), 401)
	checkContract(t, router, handler, summaryRequest("valid", "01"), 400)
	checkContract(t, router, handler, summaryRequest("valid", "42"), 404)
	store.err = errors.New("unavailable")
	checkContract(t, router, handler, summaryRequest("valid", "42"), 503)
}

func (s *workoutStore) Summary(context.Context, int64, int64) (domain.Summary, error) {
	if s.err != nil {
		return domain.Summary{}, s.err
	}
	return domain.Summary{}, domain.ErrNotFound
}

func editSummaryRequest(token, csrf, id, body string) *http.Request {
	req := detailsRequest(token, csrf, id, body)
	req.URL.Path = "/api/v1/workouts/" + id + "/summary"
	return req
}

func (s *workoutStore) UpdateSummary(ctx context.Context, ownerID, id int64, _ domain.Details, _ []domain.ExerciseResult) (domain.Summary, error) {
	return s.Summary(ctx, ownerID, id)
}

func (s *workoutStore) DeleteSummary(context.Context, int64, int64, int32) (bool, error) {
	return false, s.err
}
