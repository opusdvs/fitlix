package tests

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/opusdvs/fitlix/api/internal/identity/application"
	"github.com/opusdvs/fitlix/api/internal/workouts/domain"
)

const planBody = `{"requestId":"9d29ef50-d00a-49e3-930a-6c77abd6a6af","date":"2096-02-29","utcOffsetMinutes":180}`
const setGoal = `{"id":"20000000-0000-4000-8000-000000000001","weightGrams":1250,"reps":8}`
const emptyGoal = `{"id":"20000000-0000-4000-8000-000000000002","weightGrams":null,"reps":null}`
const cardioBlock = `{"id":"10000000-0000-4000-8000-000000000003","exerciseId":"33"}`
const cardioGoal = `{"durationMinutes":null,"distanceMeters":5000}`

func planWith(blocks ...string) string {
	return strings.TrimSuffix(planBody, "}") + `,"exercises":[` + strings.Join(blocks, ",") + `]}`
}

func planRequest(token, csrf, body string) *http.Request {
	req := workoutRequest(token, csrf, body)
	req.URL.Path = "/api/v1/workouts/plans"
	return req
}

func getPlanRequest(token, id string) *http.Request {
	req := workoutRequest(token, "", "")
	req.URL.Path = "/api/v1/workouts/" + id + "/plan"
	return req
}

func planCopyRequest(token, id string) *http.Request {
	req := getPlanRequest(token, id)
	req.URL.Path += "-copy"
	return req
}

func TestCreatePlanContract(t *testing.T) {
	router := contractRouter(t)
	digest := sha256.Sum256([]byte("valid"))
	auth := application.Auth{Store: &authStore{session: digest[:]}}
	session, err := auth.Session(t.Context(), "valid")
	if err != nil {
		t.Fatal(err)
	}
	store := &workoutStore{}
	handler := workoutHandler(auth, store)
	request := func(body string, status int) string {
		t.Helper()
		return checkContract(t, router, handler, planRequest("valid", session.CSRFToken, body), status).Body.String()
	}
	first := request(planBody, 201)
	var plan struct {
		ID, Date, Name, Notes string
		Version               int
		Exercises             []string
	}
	if err := json.Unmarshal([]byte(first), &plan); err != nil || plan.ID == "" || plan.Date != "2096-02-29" ||
		plan.Name != "" || plan.Notes != "" || plan.Version != 1 || plan.Exercises == nil || len(plan.Exercises) != 0 {
		t.Fatal(first, err)
	}
	if got := checkContract(t, router, handler, getPlanRequest("valid", plan.ID), 200); got.Body.String() != first {
		t.Fatal("reading an empty plan changed it", got.Body)
	}
	checkContract(t, router, handler, getPlanRequest("expired", plan.ID), 401)
	checkContract(t, router, handler, getPlanRequest("valid", "01"), 400)
	checkContract(t, router, handler, getPlanRequest("valid", "123"), 404)
	checkContract(t, router, handler, workoutRequest("valid", "", ""), 204)
	if replay := request(planBody, 200); replay != first {
		t.Fatal("retry changed the plan", replay)
	}
	if replay := request(planWith(), 200); replay != first {
		t.Fatal("explicit empty composition changed the plan", replay)
	}
	request(strings.TrimSuffix(planBody, "}")+`,"name":"Бег"}`, 409)
	request(strings.Replace(planBody, "2096-02-29", "2096-03-01", 1), 409)
	request(strings.TrimSuffix(planBody, "}")+`,"notes":"Утром"}`, 409)
	checkContract(t, router, handler, planRequest("expired", "", planBody), 401)
	checkContract(t, router, handler, planRequest("valid", "wrong", planBody), 403)
	foreign := planRequest("valid", session.CSRFToken, planBody)
	foreign.Header.Set("Origin", "https://other.test")
	checkContract(t, router, handler, foreign, 403)
	next := strings.Replace(planBody, "9d29ef50", "9d29ef51", 1)
	for _, invalid := range []string{
		"{}", strings.Replace(next, "9d29ef51", "bad", 1),
		strings.Replace(next, "180", "-721", 1), strings.Replace(next, "180", "841", 1),
		strings.Replace(next, "180", "null", 1), strings.Replace(next, "2096", "2095", 1),
		strings.Replace(next, "2096-02-29", "2020-01-01", 1),
	} {
		request(invalid, 400)
	}
	for _, extra := range []string{
		`"copyFrom":null`, `"copyFrom":1`, `"copyFrom":"0"`, `"copyFrom":"01"`, `"copyFrom":"9223372036854775808"`,
		`"ownerId":2`, `"exercises":null`, `"name":null`, `"notes":null`, `"name":"a\nb"`, `"notes":"\u0000"`,
		`"name":"` + strings.Repeat("ё", 101) + `"`, `"notes":"` + strings.Repeat("💪", 2001) + `"`,
	} {
		request(strings.TrimSuffix(next, "}")+","+extra+"}", 400)
	}
	name, notes := strings.Repeat("я", 100), strings.Repeat("💪", 2000)
	saved := request(strings.TrimSuffix(next, "}")+`,"name":"`+name+`","notes":"`+notes+`"}`, 201)
	if !strings.Contains(saved, name) || !strings.Contains(saved, notes) {
		t.Fatal("plan details missing")
	}
	// Today at UTC-12 is already in the past at UTC+14.
	today := time.Now().UTC().Add(-12 * time.Hour).Format(time.DateOnly)
	west := strings.NewReplacer("9d29ef50", "9d29ef52", "2096-02-29", today, "180", "-720").Replace(planBody)
	east := strings.Replace(west, "-720", "840", 1)
	request(east, 400)
	if request(west, 201) != request(east, 200) {
		t.Fatal("could not recover saved plan after midnight")
	}
	checkContract(t, router, handler, workoutRequest("valid", "", ""), 204)
	store.err = errors.New("offline")
	request(planBody, 503)
	checkContract(t, router, handler, getPlanRequest("valid", plan.ID), 503)
}

func TestPlanGoalsContract(t *testing.T) {
	router := contractRouter(t)
	digest := sha256.Sum256([]byte("valid"))
	auth := application.Auth{Store: &authStore{session: digest[:]}}
	session, err := auth.Session(t.Context(), "valid")
	if err != nil {
		t.Fatal(err)
	}
	handler := workoutHandler(auth, &workoutStore{})
	request := func(body string, status int) string {
		t.Helper()
		return checkContract(t, router, handler, planRequest("valid", session.CSRFToken, body), status).Body.String()
	}
	strength := withSets(blockB, setGoal)
	cardio := withCardio(cardioBlock, cardioGoal)
	for _, invalid := range []string{
		"null", blockA, strength + "," + strength, withSets(blockA, setGoal, setGoal),
		withCardio(strength, cardioGoal), withCardio(cardioBlock, "null"), withCardio(cardioBlock, `{}`),
		withSets(blockA, fullSet), withSets(blockA, completedSet), withSets(blockA, "null"),
		strings.Replace(strength, "10000000-", "A0000000-", 1),
		strings.Replace(strength, "20000000-", "bad-", 1),
		strings.Replace(strength, `"exerciseId":"1"`, `"exerciseId":"01"`, 1),
		strings.Replace(strength, `"exerciseId":"1"`, `"exerciseId":1`, 1),
		strings.Replace(strength, `"weightGrams":1250,`, "", 1),
		strings.Replace(strength, "1250", "-1", 1), strings.Replace(strength, "1250", "1.5", 1),
		strings.Replace(strength, "1250", "2147483648", 1),
		strings.Replace(strength, `"reps":8`, `"reps":0`, 1),
		strings.Replace(strength, `"reps":8`, `"Reps":8`, 1),
		strings.Replace(strength, `"reps":8`, `"reps":8,"extra":null`, 1),
		strings.Replace(cardio, "5000", "0", 1), strings.Replace(cardio, "5000", "2147483648", 1),
		strings.Replace(cardio, "null", "-5", 1), strings.Replace(cardio, "null", `"5"`, 1),
		strings.Replace(cardio, `,"distanceMeters":5000`, "", 1),
		strings.Replace(cardio, "5000", `5000,"completed":false`, 1),
	} {
		request(planWith(invalid), 400)
	}
	body := planWith(withSets(blockB, setGoal, emptyGoal), withCardio(cardioBlock, cardioGoal), withSets(blockA))
	saved := request(body, 201)
	copy := checkContract(t, router, handler, planCopyRequest("valid", "42"), 200).Body.String()
	var source, draft struct {
		Name      string
		Version   int
		Exercises json.RawMessage
	}
	if json.Unmarshal([]byte(saved), &source) != nil || json.Unmarshal([]byte(copy), &draft) != nil ||
		source.Name != draft.Name || draft.Version != 1 || string(source.Exercises) != string(draft.Exercises) {
		t.Fatal("plan copy lost exercises or goals", copy)
	}
	checkContract(t, router, handler, planCopyRequest("expired", "42"), 401)
	checkContract(t, router, handler, planCopyRequest("valid", "01"), 400)
	checkContract(t, router, handler, planCopyRequest("valid", "123"), 404)
	if strings.Count(saved, `"isPersonal":false`) != 3 {
		t.Fatal("expected shared exercises in plan", saved)
	}
	if !strings.Contains(saved, `"sets":[`+setGoal+","+emptyGoal+`]`) || !strings.Contains(saved, cardioGoal) ||
		!strings.Contains(saved, `"sets":[]`) || strings.Count(saved, `"isBodyweight":true`) != 2 ||
		strings.Index(saved, setGoal) > strings.Index(saved, cardioGoal) || strings.Contains(saved, "completed") {
		t.Fatal("wrong plan composition", saved)
	}
	for _, changed := range []string{
		planBody, planWith(withSets(blockB, setGoal, emptyGoal), withSets(blockA), withCardio(cardioBlock, cardioGoal)),
		planWith(withSets(blockB, emptyGoal, setGoal), withCardio(cardioBlock, cardioGoal), withSets(blockA)),
		strings.Replace(body, "1250", "0", 1), strings.Replace(body, `"reps":8`, `"reps":null`, 1),
		strings.Replace(body, "5000", "6000", 1), strings.Replace(body, `"durationMinutes":null`, `"durationMinutes":5`, 1),
		strings.Replace(body, `"exerciseId":"1"`, `"exerciseId":"2"`, 1),
		strings.Replace(body, "10000000-", "10000001-", 1), strings.Replace(body, "20000000-", "20000001-", 1),
	} {
		request(changed, 409)
	}
	if replay := request(body, 200); replay != saved {
		t.Fatal("a conflict changed the plan", replay)
	}
}

func (s *workoutStore) InsertPlan(_ context.Context, _, _ int64, requestID string, details domain.Details, blocks []domain.Block) (domain.Plan, bool, error) {
	if s.requestID == requestID || s.err != nil {
		return domain.Plan{}, false, s.err
	}
	s.requestID = requestID
	s.plan = domain.Plan{ID: 42, Details: details}
	for i, block := range testBlocks(blocks) {
		s.plan.Exercises = append(s.plan.Exercises, domain.PlanExercise{
			Block: blocks[i], Exercise: block.Exercise,
		})
	}
	return s.plan, true, nil
}

func (s *workoutStore) PlanByRequest(_ context.Context, _ int64, requestID string) (domain.Plan, bool, error) {
	return s.plan, s.requestID == requestID, s.err
}

func (s *workoutStore) Plan(_ context.Context, _ int64, id int64) (domain.Plan, error) {
	if s.plan.ID != id {
		return domain.Plan{}, domain.ErrNotFound
	}
	return s.plan, s.err
}

func (s *workoutStore) PlanCopy(ctx context.Context, ownerID, id int64) (domain.Plan, error) {
	return s.Plan(ctx, ownerID, id)
}

func updatePlanRequest(token, csrf, id, body string) *http.Request {
	req := workoutRequest(token, csrf, body)
	req.Method = "PUT"
	req.URL.Path = "/api/v1/workouts/" + id + "/plan"
	return req
}

func deletePlanRequest(token, csrf, id, version string) *http.Request {
	req := getPlanRequest(token, id)
	req.Method = "DELETE"
	req.Header.Set("Origin", workoutOrigin)
	req.Header.Set("X-CSRF-Token", csrf)
	req.URL.RawQuery = "version=" + version
	return req
}

const editBody = `{"version":1,"date":"2097-01-01","utcOffsetMinutes":180,"name":"Ноги","notes":"Вечером","exercises":[]}`

func TestEditPlanContract(t *testing.T) {
	router := contractRouter(t)
	digest := sha256.Sum256([]byte("valid"))
	auth := application.Auth{Store: &authStore{session: digest[:]}}
	session, err := auth.Session(t.Context(), "valid")
	if err != nil {
		t.Fatal(err)
	}
	csrf := session.CSRFToken
	handler := workoutHandler(auth, &workoutStore{})
	check := func(req *http.Request, status int) string {
		t.Helper()
		return checkContract(t, router, handler, req, status).Body.String()
	}
	first := check(planRequest("valid", csrf, planBody), 201)
	update := func(body string, status int) string {
		t.Helper()
		return check(updatePlanRequest("valid", csrf, "42", body), status)
	}
	for _, req := range []*http.Request{updatePlanRequest("valid", csrf, "42", editBody), deletePlanRequest("valid", csrf, "42", "1")} {
		req.Header.Set("Origin", "https://other.test")
		check(req, 403)
	}
	check(updatePlanRequest("valid", "wrong", "42", editBody), 403)
	check(deletePlanRequest("valid", "wrong", "42", "1"), 403)
	check(updatePlanRequest("expired", csrf, "42", editBody), 401)
	check(deletePlanRequest("expired", csrf, "42", "1"), 401)
	check(updatePlanRequest("valid", csrf, "123", editBody), 404)
	check(deletePlanRequest("valid", csrf, "123", "1"), 404)
	for _, version := range []string{"", "0", "1&version=2", "2147483648", "-1"} {
		check(deletePlanRequest("valid", csrf, "42", version), 400)
	}
	for _, bad := range []string{
		strings.Replace(editBody, "2097-01-01", "2020-01-01", 1),
		strings.Replace(editBody, "180", "841", 1),
		strings.Replace(editBody, `"version":1`, `"version":0`, 1),
		strings.Replace(editBody, `,"exercises":[]`, "", 1),
		strings.Replace(editBody, "[]", "null", 1),
		strings.Replace(editBody, "[]", "["+withSets(blockA, completedSet)+"]", 1),
		strings.Replace(editBody, "Ноги", strings.Repeat("ж", 101), 1),
	} {
		update(bad, 400)
	}
	if got := check(getPlanRequest("valid", "42"), 200); got != first {
		t.Fatal(got)
	}
	body := strings.Replace(editBody, "[]", "["+withSets(blockA, emptyGoal)+","+withCardio(cardioBlock, cardioGoal)+"]", 1)
	saved := update(body, 200)
	if !strings.Contains(saved, `"version":2`) || !strings.Contains(saved, `"date":"2097-01-01"`) || !strings.Contains(saved, cardioGoal) || !strings.Contains(saved, emptyGoal) || check(getPlanRequest("valid", "42"), 200) != saved {
		t.Fatal(saved)
	}
	for _, conflict := range []string{update(editBody, 409), check(deletePlanRequest("valid", csrf, "42", "1"), 409)} {
		if !strings.Contains(conflict, strings.TrimSpace(saved)) {
			t.Fatal(conflict)
		}
	}
	check(deletePlanRequest("valid", csrf, "42", "2"), 204)
	check(deletePlanRequest("valid", csrf, "42", "2"), 404)
	update(editBody, 404)
	check(getPlanRequest("valid", "42"), 404)
}

func (s *workoutStore) UpdatePlan(_ context.Context, _ int64, previous domain.Plan, details domain.Details, blocks []domain.Block) (domain.Plan, bool, error) {
	if previous.ID != s.plan.ID || details.Version != s.plan.Version {
		return domain.Plan{}, false, nil
	}
	details.Version++
	s.plan = domain.Plan{ID: previous.ID, Details: details}
	for i, block := range testBlocks(blocks) {
		s.plan.Exercises = append(s.plan.Exercises, domain.PlanExercise{Block: blocks[i], Exercise: block.Exercise})
	}
	return s.plan, true, nil
}

func (s *workoutStore) DeletePlan(_ context.Context, _, id int64, version int32) (bool, error) {
	if s.plan.ID != id || s.plan.Version != version {
		return false, nil
	}
	s.plan = domain.Plan{}
	return true, nil
}
