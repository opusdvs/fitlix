package workouthttp

import (
	"encoding/json"
	"errors"
	"net/http"

	httpapi "github.com/opusdvs/fitlix/api/internal/platform/http"
	"github.com/opusdvs/fitlix/api/internal/workouts/domain"
)

func (h Handler) CreatePlan(w http.ResponseWriter, r *http.Request, ownerID int64) error {
	var body map[string]json.RawMessage
	var requestID, rawSource string
	var offset int
	var details domain.Details
	if !httpapi.DecodeJSONLimit(w, r, &body, maxWorkoutBytes) ||
		!field(body, "requestId", &requestID) || !field(body, "utcOffsetMinutes", &offset) ||
		!field(body, "date", &details.Date) ||
		(body["copyFrom"] != nil && (!field(body, "copyFrom", &rawSource) || rawSource == "")) ||
		(body["name"] != nil && !field(body, "name", &details.Name)) ||
		(body["notes"] != nil && !field(body, "notes", &details.Notes)) {
		httpapi.WriteError(w, 400, "invalid_request")
		return nil
	}
	copyFrom, valid := parseID(rawSource)
	if rawSource != "" && !valid {
		httpapi.WriteError(w, 400, "invalid_request")
		return nil
	}
	blocks, ok := readBlocks(body, planInput)
	if !ok {
		httpapi.WriteError(w, 400, "invalid_request")
		return nil
	}
	plan, created, err := h.Workouts.CreatePlan(r.Context(), ownerID, copyFrom, requestID, offset, details, blocks)
	switch {
	case errors.Is(err, domain.ErrInvalidDetails), errors.Is(err, domain.ErrInvalidOffset), errors.Is(err, domain.ErrInvalidExercises):
		httpapi.WriteError(w, 400, "invalid_request")
		return nil
	case errors.Is(err, domain.ErrPlanConflict):
		httpapi.WriteError(w, 409, "plan_request_conflict")
		return nil
	case err != nil:
		return err
	}
	return writePlan(w, plan, created)
}

func (h Handler) Plan(w http.ResponseWriter, r *http.Request, ownerID int64) error {
	id, valid := pathID(r)
	if !valid {
		httpapi.WriteError(w, 400, "invalid_request")
		return nil
	}
	plan, err := h.Workouts.Plan(r.Context(), ownerID, id)
	if errors.Is(err, domain.ErrNotFound) {
		httpapi.WriteError(w, 404, "workout_not_found")
		return nil
	}
	if err != nil {
		return err
	}
	return writePlan(w, plan, false)
}

func (h Handler) PlanCopy(w http.ResponseWriter, r *http.Request, ownerID int64) error {
	id, valid := pathID(r)
	if !valid {
		httpapi.WriteError(w, 400, "invalid_request")
		return nil
	}
	source, err := h.Workouts.PlanCopy(r.Context(), ownerID, id)
	switch {
	case errors.Is(err, domain.ErrNotFound):
		httpapi.WriteError(w, 404, "workout_not_found")
	case errors.Is(err, domain.ErrInvalidExercises):
		httpapi.WriteError(w, 409, "workout_exercise_changed")
	case err != nil:
		return err
	default:
		w.Header().Set("Content-Type", "application/json")
		return json.NewEncoder(w).Encode(struct {
			Name      string         `json:"name"`
			Version   int32          `json:"version"`
			Exercises []planExercise `json:"exercises"`
		}{source.Name, source.Version, planExercises(source.Exercises)})
	}
	return nil
}

type planSetGoal struct {
	ID          string `json:"id"`
	WeightGrams *int32 `json:"weightGrams"`
	Reps        *int32 `json:"reps"`
}

type planCardioGoal struct {
	DurationMinutes *int32 `json:"durationMinutes"`
	DistanceMeters  *int32 `json:"distanceMeters"`
}

type planGoal struct {
	ID         string          `json:"id"`
	ExerciseID int64           `json:"exerciseId,string"`
	Sets       []planSetGoal   `json:"sets,omitzero"`
	Cardio     *planCardioGoal `json:"cardio,omitempty"`
}

type planExercise struct {
	planGoal
	Name         string `json:"name"`
	IsPersonal   bool   `json:"isPersonal"`
	IsBodyweight bool   `json:"isBodyweight"`
}

type planResponse struct {
	ID        int64          `json:"id,string"`
	Status    string         `json:"status"`
	Date      string         `json:"date"`
	Name      string         `json:"name"`
	Notes     string         `json:"notes"`
	Version   int32          `json:"version"`
	Exercises []planExercise `json:"exercises"`
}

func writePlan(w http.ResponseWriter, plan domain.Plan, created bool) error {
	w.Header().Set("Content-Type", "application/json")
	if created {
		w.WriteHeader(http.StatusCreated)
	}
	return json.NewEncoder(w).Encode(planPayload(plan))
}

func goalPayload(block domain.Block) planGoal {
	entry := planGoal{ID: block.ID, ExerciseID: block.ExerciseID}
	if c := block.Cardio; c != nil {
		entry.Cardio = &planCardioGoal{c.DurationMinutes, c.DistanceMeters}
	} else {
		entry.Sets = make([]planSetGoal, len(block.Sets))
		for i, set := range block.Sets {
			entry.Sets[i] = planSetGoal{set.ID, set.WeightGrams, set.Reps}
		}
	}
	return entry
}

func planExercises(blocks []domain.PlanExercise) []planExercise {
	exercises := make([]planExercise, len(blocks))
	for i, block := range blocks {
		exercises[i] = planExercise{
			planGoal: goalPayload(block.Block), Name: block.Exercise.Name,
			IsPersonal: block.Exercise.IsPersonal, IsBodyweight: block.Exercise.IsBodyweight,
		}
	}
	return exercises
}

func planPayload(plan domain.Plan) planResponse {
	return planResponse{plan.ID, "planned", plan.Date, plan.Name, plan.Notes, plan.Version, planExercises(plan.Exercises)}
}

func (h Handler) UpdatePlan(w http.ResponseWriter, r *http.Request, ownerID int64) error {
	id, valid := pathID(r)
	var body map[string]json.RawMessage
	var details domain.Details
	var offset int
	if !valid || !httpapi.DecodeJSONLimit(w, r, &body, maxWorkoutBytes) ||
		!field(body, "version", &details.Version) || !field(body, "utcOffsetMinutes", &offset) ||
		!field(body, "date", &details.Date) || !field(body, "name", &details.Name) ||
		!field(body, "notes", &details.Notes) || body["exercises"] == nil {
		httpapi.WriteError(w, 400, "invalid_request")
		return nil
	}
	blocks, ok := readBlocks(body, planInput)
	if !ok {
		httpapi.WriteError(w, 400, "invalid_request")
		return nil
	}
	plan, err := h.Workouts.UpdatePlan(r.Context(), ownerID, id, offset, details, blocks)
	if err != nil {
		return writePlanError(w, plan, err)
	}
	return writePlan(w, plan, false)
}

func (h Handler) DeletePlan(w http.ResponseWriter, r *http.Request, ownerID int64) error {
	id, version, valid := deleteParams(r)
	if !valid {
		httpapi.WriteError(w, 400, "invalid_request")
		return nil
	}
	plan, err := h.Workouts.DeletePlan(r.Context(), ownerID, id, version)
	if err != nil {
		return writePlanError(w, plan, err)
	}
	w.WriteHeader(http.StatusNoContent)
	return nil
}

func writePlanError(w http.ResponseWriter, plan domain.Plan, err error) error {
	switch {
	case errors.Is(err, domain.ErrInvalidDetails), errors.Is(err, domain.ErrInvalidOffset), errors.Is(err, domain.ErrInvalidExercises):
		httpapi.WriteError(w, 400, "invalid_request")
	case errors.Is(err, domain.ErrNotFound):
		httpapi.WriteError(w, 404, "workout_not_found")
	case errors.Is(err, domain.ErrConflict):
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusConflict)
		return json.NewEncoder(w).Encode(struct {
			Code string       `json:"code"`
			Plan planResponse `json:"plan"`
		}{"plan_conflict", planPayload(plan)})
	default:
		return err
	}
	return nil
}
