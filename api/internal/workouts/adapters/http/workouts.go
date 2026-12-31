package workouthttp

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"strconv"
	"time"

	httpapi "github.com/opusdvs/fitlix/api/internal/platform/http"
	"github.com/opusdvs/fitlix/api/internal/workouts/application"
	"github.com/opusdvs/fitlix/api/internal/workouts/domain"
)

type Handler struct{ Workouts application.Workouts }

func (h Handler) Register(handle httpapi.SessionRoutes) {
	handle("GET /api/v1/exercises/{id}/history", h.ExerciseHistory)
	handle("POST /api/v1/workouts", h.Start)
	handle("POST /api/v1/workouts/plans", h.CreatePlan)
	handle("POST /api/v1/workouts/{id}/plan/start", h.StartPlan)
	handle("POST /api/v1/workouts/{id}/repeat", h.Repeat)
	handle("GET /api/v1/workouts/{id}/plan", h.Plan)
	handle("GET /api/v1/workouts/{id}/plan-copy", h.PlanCopy)
	handle("PUT /api/v1/workouts/{id}/plan", h.UpdatePlan)
	handle("DELETE /api/v1/workouts/{id}/plan", h.DeletePlan)
	handle("GET /api/v1/workouts/overview", h.Overview)
	handle("GET /api/v1/workouts/calendar", h.Calendar)
	handle("GET /api/v1/workouts/active", h.Active)
	handle("GET /api/v1/workouts/{id}/summary", h.Summary)
	handle("PUT /api/v1/workouts/{id}/summary", h.UpdateSummary)
	handle("DELETE /api/v1/workouts/{id}/summary", h.DeleteSummary)
	handle("PUT /api/v1/workouts/{id}/exercises", h.UpdateExercises)
	handle("PUT /api/v1/workouts/{id}/details", h.UpdateDetails)
	handle("PUT /api/v1/workouts/{id}/completion", h.Complete)
	handle("PUT /api/v1/workouts/{id}/cancellation", h.Cancel)
}

func (h Handler) UpdateDetails(w http.ResponseWriter, r *http.Request, ownerID int64) error {
	id, valid := pathID(r)
	var body map[string]json.RawMessage
	var details domain.Details
	if !valid || !httpapi.DecodeJSONLimit(w, r, &body, 32<<10) ||
		!field(body, "name", &details.Name) || !field(body, "date", &details.Date) ||
		!field(body, "notes", &details.Notes) || !field(body, "version", &details.Version) || len(body) != 0 {
		httpapi.WriteError(w, 400, "invalid_request")
		return nil
	}
	workout, err := h.Workouts.UpdateDetails(r.Context(), ownerID, id, details)
	return writeUpdate(w, workout, err)
}

func writeUpdate(w http.ResponseWriter, workout domain.ActiveWorkout, err error) error {
	switch {
	case errors.Is(err, domain.ErrInvalidDetails), errors.Is(err, domain.ErrInvalidExercises):
		httpapi.WriteError(w, 400, "invalid_request")
	case errors.Is(err, domain.ErrNotFound):
		httpapi.WriteError(w, 404, "workout_not_found")
	case errors.Is(err, domain.ErrConflict):
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusConflict)
		return json.NewEncoder(w).Encode(struct {
			Code    string        `json:"code"`
			Workout activeWorkout `json:"workout"`
		}{"workout_conflict", response(workout)})
	case err != nil:
		return err
	default:
		return writeActive(w, workout, http.StatusOK)
	}
	return nil
}

type exercise struct {
	ID           int64  `json:"id,string"`
	Name         string `json:"name"`
	Type         string `json:"type"`
	MuscleGroup  string `json:"muscleGroup,omitempty"`
	IsPersonal   bool   `json:"isPersonal"`
	IsBodyweight bool   `json:"isBodyweight,omitempty"`
	Note         string `json:"note,omitempty"`
}

type workoutSet struct {
	ID          string `json:"id"`
	WeightGrams *int32 `json:"weightGrams"`
	Reps        *int32 `json:"reps"`
	Completed   bool   `json:"completed"`
}

type cardioResult struct {
	DurationMinutes *int32 `json:"durationMinutes"`
	DistanceMeters  *int32 `json:"distanceMeters"`
	Completed       bool   `json:"completed"`
}

type workoutExercise struct {
	ID       string        `json:"id"`
	Exercise exercise      `json:"exercise"`
	Sets     []workoutSet  `json:"sets"`
	Cardio   *cardioResult `json:"cardio,omitempty"`
}

type sourcePlan struct {
	Name string `json:"name"`
	Date string `json:"date"`
}

type sourceWorkout struct {
	ID      int64  `json:"id,string"`
	Version int32  `json:"version"`
	Date    string `json:"date"`
}

type previousSet struct {
	ID          string `json:"id"`
	WeightGrams *int32 `json:"weightGrams"`
	Reps        int32  `json:"reps"`
}

type previousResult struct {
	BlockID string         `json:"blockId"`
	Date    string         `json:"date"`
	Sets    []previousSet  `json:"sets,omitempty"`
	Cardio  *summaryCardio `json:"cardio,omitempty"`
}

type activeWorkout struct {
	PreviousResults []previousResult  `json:"previousResults,omitempty"`
	SourceWorkout   *sourceWorkout    `json:"sourceWorkout,omitempty"`
	Exercises       []workoutExercise `json:"exercises"`
	SourcePlan      *sourcePlan       `json:"sourcePlan,omitempty"`
	PlanGoals       []planGoal        `json:"planGoals,omitzero"`
	ID              int64             `json:"id,string"`
	Status          string            `json:"status"`
	Date            string            `json:"date"`
	StartedAt       time.Time         `json:"startedAt"`
	Name            string            `json:"name"`
	Notes           string            `json:"notes"`
	Version         int32             `json:"version"`
}

func exercisePayload(item domain.Exercise) exercise {
	return exercise{
		ID: item.ID, Name: item.Name, Type: string(item.Type), MuscleGroup: item.MuscleGroup,
		IsPersonal: item.IsPersonal, IsBodyweight: item.IsBodyweight,
	}
}

func response(workout domain.ActiveWorkout) activeWorkout {
	blocks := make([]workoutExercise, len(workout.Exercises))
	for i, block := range workout.Exercises {
		value := exercisePayload(block.Exercise)
		value.Note = block.Exercise.Note
		sets := make([]workoutSet, len(block.Sets))
		for j, set := range block.Sets {
			sets[j] = workoutSet{ID: set.ID, WeightGrams: set.WeightGrams, Reps: set.Reps, Completed: set.IsCompleted()}
		}
		blocks[i] = workoutExercise{ID: block.ID, Exercise: value, Sets: sets}
		if c := block.Cardio; c != nil {
			blocks[i].Cardio = &cardioResult{DurationMinutes: c.DurationMinutes, DistanceMeters: c.DistanceMeters, Completed: c.Completed}
		}
	}
	result := activeWorkout{
		Exercises: blocks,
		ID:        workout.ID, Status: "active", Date: workout.Date, StartedAt: workout.StartedAt,
		Name: workout.Name, Notes: workout.Notes, Version: workout.Version,
	}
	if source := workout.SourceWorkout; source != nil {
		result.SourceWorkout = &sourceWorkout{ID: source.ID, Version: source.Version, Date: source.Date}
	}
	for _, previous := range workout.PreviousResults {
		hint := previousResult{BlockID: previous.BlockID, Date: previous.Date, Cardio: (*summaryCardio)(previous.Cardio)}
		for _, set := range previous.Sets {
			hint.Sets = append(hint.Sets, previousSet(set))
		}
		result.PreviousResults = append(result.PreviousResults, hint)
	}
	if plan := workout.SourcePlan; plan != nil {
		result.SourcePlan = &sourcePlan{Name: plan.Name, Date: plan.Date}
		result.PlanGoals = make([]planGoal, len(plan.Goals))
		for i, block := range plan.Goals {
			result.PlanGoals[i] = goalPayload(block)
		}
	}
	return result
}

func writeActive(w http.ResponseWriter, workout domain.ActiveWorkout, status int) error {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	return json.NewEncoder(w).Encode(response(workout))
}

func (h Handler) Active(w http.ResponseWriter, r *http.Request, ownerID int64) error {
	workout, found, err := h.Workouts.Active(r.Context(), ownerID)
	if err != nil {
		return err
	}
	if !found {
		w.WriteHeader(http.StatusNoContent)
		return nil
	}
	return writeActive(w, workout, http.StatusOK)
}

func (h Handler) Start(w http.ResponseWriter, r *http.Request, ownerID int64) error {
	var body map[string]json.RawMessage
	var offset int
	if !httpapi.DecodeJSONLimit(w, r, &body, maxWorkoutBytes) || !field(body, "utcOffsetMinutes", &offset) {
		httpapi.WriteError(w, 400, "invalid_request")
		return nil
	}
	var date *string
	if _, ok := body["date"]; ok && !field(body, "date", &date) {
		httpapi.WriteError(w, 400, "invalid_request")
		return nil
	}
	blocks, ok := readBlocks(body, startInput)
	if !ok {
		httpapi.WriteError(w, 400, "invalid_request")
		return nil
	}
	workout, created, err := h.Workouts.Start(r.Context(), ownerID, offset, date, blocks)
	if errors.Is(err, domain.ErrInvalidOffset) || errors.Is(err, domain.ErrInvalidDetails) || errors.Is(err, domain.ErrInvalidExercises) {
		httpapi.WriteError(w, 400, "invalid_request")
		return nil
	}
	if err != nil {
		return err
	}
	if created {
		return writeActive(w, workout, http.StatusCreated)
	}
	return writeActive(w, workout, http.StatusOK)
}

const maxWorkoutBytes = 1 << 20

// Consume fields by their exact OpenAPI name. Unknown fields remain in the map.
func field(body map[string]json.RawMessage, key string, value any) bool {
	raw := body[key]
	delete(body, key)
	return len(raw) > 0 && string(raw) != "null" && json.Unmarshal(raw, value) == nil
}

type blockInput int

const (
	startInput blockInput = iota
	updateInput
	planInput
)

func readSets(block map[string]json.RawMessage, input blockInput) ([]domain.Set, bool) {
	if _, ok := block["sets"]; !ok {
		return nil, true
	}
	var items []map[string]json.RawMessage
	if !field(block, "sets", &items) {
		return nil, false
	}
	sets := make([]domain.Set, len(items))
	for i, item := range items {
		if _, ok := item["completed"]; ok && (input == planInput || !field(item, "completed", &sets[i].Completed)) {
			return nil, false
		}
		// Metrics are required but nullable. An absent key fails JSON decoding.
		if len(item) != 3 || !field(item, "id", &sets[i].ID) ||
			json.Unmarshal(item["weightGrams"], &sets[i].WeightGrams) != nil ||
			json.Unmarshal(item["reps"], &sets[i].Reps) != nil {
			return nil, false
		}
	}
	return sets, true
}

func readBlocks(body map[string]json.RawMessage, input blockInput) ([]domain.Block, bool) {
	if input != updateInput && len(body) == 0 {
		return nil, true
	}
	var items []map[string]json.RawMessage
	if !field(body, "exercises", &items) || len(body) != 0 {
		return nil, false
	}
	blocks := make([]domain.Block, len(items))
	for i, item := range items {
		var raw string
		if _, ok := item["cardio"]; ok {
			var fields map[string]json.RawMessage
			var result domain.CardioResult
			if !field(item, "cardio", &fields) ||
				(input != planInput && !field(fields, "completed", &result.Completed)) || len(fields) != 2 ||
				json.Unmarshal(fields["durationMinutes"], &result.DurationMinutes) != nil ||
				json.Unmarshal(fields["distanceMeters"], &result.DistanceMeters) != nil {
				return nil, false
			}
			blocks[i].Cardio = &result
		}
		sets, ok := readSets(item, input)
		if input == planInput && (sets == nil) == (blocks[i].Cardio == nil) {
			return nil, false
		}
		if !ok || !field(item, "id", &blocks[i].ID) || !field(item, "exerciseId", &raw) || len(item) != 0 {
			return nil, false
		}
		id, err := strconv.ParseInt(raw, 10, 64)
		if err != nil || raw != strconv.FormatInt(id, 10) {
			return nil, false
		}
		blocks[i].ExerciseID = id
		blocks[i].Sets = sets
	}
	return blocks, true
}

func pathID(r *http.Request) (int64, bool) {
	return parseID(r.PathValue("id"))
}

func parseID(raw string) (int64, bool) {
	id, err := strconv.ParseInt(raw, 10, 64)
	return id, err == nil && id > 0 && raw == strconv.FormatInt(id, 10)
}

func deleteParams(r *http.Request) (int64, int32, bool) {
	id, valid := pathID(r)
	query, parseErr := url.ParseQuery(r.URL.RawQuery)
	raw := query.Get("version")
	version, err := strconv.ParseInt(raw, 10, 32)
	return id, int32(version), valid && parseErr == nil && len(query["version"]) == 1 &&
		err == nil && raw == strconv.FormatInt(version, 10)
}

func (h Handler) UpdateExercises(w http.ResponseWriter, r *http.Request, ownerID int64) error {
	id, valid := pathID(r)
	var body map[string]json.RawMessage
	var version int32
	if !valid || !httpapi.DecodeJSONLimit(w, r, &body, maxWorkoutBytes) || !field(body, "version", &version) {
		httpapi.WriteError(w, 400, "invalid_request")
		return nil
	}
	blocks, ok := readBlocks(body, updateInput)
	if !ok {
		httpapi.WriteError(w, 400, "invalid_request")
		return nil
	}
	workout, err := h.Workouts.UpdateExercises(r.Context(), ownerID, id, version, blocks)
	return writeUpdate(w, workout, err)
}

func readWorkoutVersion(w http.ResponseWriter, r *http.Request) (int64, int32, bool) {
	id, valid := pathID(r)
	var body map[string]json.RawMessage
	var version int32
	if !valid || !httpapi.DecodeJSONLimit(w, r, &body, 1024) ||
		!field(body, "version", &version) || len(body) != 0 {
		httpapi.WriteError(w, 400, "invalid_request")
		return 0, 0, false
	}
	return id, version, true
}

func (h Handler) Cancel(w http.ResponseWriter, r *http.Request, ownerID int64) error {
	id, version, ok := readWorkoutVersion(w, r)
	if !ok {
		return nil
	}
	conflict, err := h.Workouts.Cancel(r.Context(), ownerID, id, version)
	if err != nil {
		return writeUpdate(w, conflict, err)
	}
	w.WriteHeader(http.StatusNoContent)
	return nil
}

func (h Handler) Complete(w http.ResponseWriter, r *http.Request, ownerID int64) error {
	id, version, ok := readWorkoutVersion(w, r)
	if !ok {
		return nil
	}
	result, conflict, err := h.Workouts.Complete(r.Context(), ownerID, id, version)
	if conflict != nil {
		return writeUpdate(w, *conflict, err)
	}
	if err != nil {
		return writeUpdate(w, domain.ActiveWorkout{}, err)
	}
	w.Header().Set("Content-Type", "application/json")
	return json.NewEncoder(w).Encode(struct {
		ID      int64  `json:"id,string"`
		Status  string `json:"status"`
		Date    string `json:"date"`
		Version int32  `json:"version"`
	}{result.ID, "completed", result.Date, result.Version})
}

func (h Handler) StartPlan(w http.ResponseWriter, r *http.Request, ownerID int64) error {
	return startFromRecord(w, r, ownerID, h.Workouts.StartPlan, "plan_changed", "plan_exercise_changed")
}

func (h Handler) Repeat(w http.ResponseWriter, r *http.Request, ownerID int64) error {
	return startFromRecord(w, r, ownerID, h.Workouts.Repeat, "workout_changed", "workout_exercise_changed")
}

type startRecording func(context.Context, int64, int64, int32, int) (domain.ActiveWorkout, bool, error)

func startFromRecord(w http.ResponseWriter, r *http.Request, ownerID int64, start startRecording, changed, exerciseChanged string) error {
	id, valid := pathID(r)
	var body map[string]json.RawMessage
	var offset int
	var version int32
	if !valid || !httpapi.DecodeJSONLimit(w, r, &body, 1024) ||
		!field(body, "version", &version) || !field(body, "utcOffsetMinutes", &offset) || len(body) != 0 {
		httpapi.WriteError(w, 400, "invalid_request")
		return nil
	}
	workout, created, err := start(r.Context(), ownerID, id, version, offset)
	switch {
	case errors.Is(err, domain.ErrConflict):
		httpapi.WriteError(w, 409, changed)
	case errors.Is(err, domain.ErrWorkoutActive):
		httpapi.WriteError(w, 409, "workout_active")
	case errors.Is(err, domain.ErrInvalidExercises):
		httpapi.WriteError(w, 409, exerciseChanged)
	case errors.Is(err, domain.ErrInvalidDetails), errors.Is(err, domain.ErrInvalidOffset):
		httpapi.WriteError(w, 400, "invalid_request")
	case errors.Is(err, domain.ErrNotFound):
		httpapi.WriteError(w, 404, "workout_not_found")
	case err != nil:
		return err
	case created:
		return writeActive(w, workout, http.StatusCreated)
	default:
		return writeActive(w, workout, http.StatusOK)
	}
	return nil
}
