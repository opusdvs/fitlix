package workouthttp

import (
	"encoding/json"
	"errors"
	"net/http"
	"net/url"

	httpapi "github.com/opusdvs/fitlix/api/internal/platform/http"
	"github.com/opusdvs/fitlix/api/internal/workouts/domain"
)

type historyWorkout struct {
	ID      int64         `json:"id,string"`
	Date    string        `json:"date"`
	Name    string        `json:"name"`
	Results []blockResult `json:"results"`
}

type exerciseHistory struct {
	Exercise     exercise         `json:"exercise"`
	WorkoutCount int              `json:"workoutCount"`
	Workouts     []historyWorkout `json:"workouts,omitzero"`
}

func (h Handler) ExerciseHistory(w http.ResponseWriter, r *http.Request, ownerID int64) error {
	id, ok := pathID(r)
	query, err := url.ParseQuery(r.URL.RawQuery)
	values, supplied := query["countOnly"]
	if !ok || err != nil || supplied && (len(values) != 1 || values[0] != "true" && values[0] != "false") {
		httpapi.WriteError(w, 400, "invalid_request")
		return nil
	}
	countOnly := query.Get("countOnly") == "true"
	result, err := h.Workouts.ExerciseHistory(r.Context(), ownerID, id, countOnly)
	if errors.Is(err, domain.ErrNotFound) {
		httpapi.WriteError(w, 404, "exercise_not_found")
		return nil
	}
	if err != nil {
		return err
	}
	payload := exerciseHistory{Exercise: exercisePayload(result.Exercise), WorkoutCount: result.WorkoutCount}
	if !countOnly {
		payload.Workouts = make([]historyWorkout, len(result.Workouts))
		for i, workout := range result.Workouts {
			results := make([]blockResult, len(workout.Results))
			for j, block := range workout.Results {
				results[j] = blockResultPayload(block)
			}
			payload.Workouts[i] = historyWorkout{ID: workout.ID, Date: workout.Date, Name: workout.Name, Results: results}
		}
	}
	w.Header().Set("Content-Type", "application/json")
	return json.NewEncoder(w).Encode(payload)
}
