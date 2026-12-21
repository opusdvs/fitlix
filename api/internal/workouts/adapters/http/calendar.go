package workouthttp

import (
	"encoding/json"
	"net/http"
	"net/url"
	"time"

	httpapi "github.com/opusdvs/fitlix/api/internal/platform/http"
)

type calendarResult struct {
	ExerciseCount   int64  `json:"exerciseCount"`
	SetCount        int64  `json:"setCount"`
	DurationMinutes int64  `json:"durationMinutes"`
	DistanceMeters  *int64 `json:"distanceMeters"`
}

type calendarPlan struct {
	Notes     string         `json:"notes"`
	Exercises []string       `json:"exercises"`
	Goals     []calendarGoal `json:"goals"`
}

type calendarGoal struct {
	SetCount        int64  `json:"setCount"`
	DurationMinutes *int32 `json:"durationMinutes"`
}

type calendarWorkout struct {
	Version int32           `json:"version"`
	ID      int64           `json:"id,string"`
	Status  string          `json:"status"`
	Name    string          `json:"name"`
	Result  *calendarResult `json:"result,omitempty"`
	*calendarPlan
}

type calendarDay struct {
	Date           string            `json:"date"`
	CompletedCount int               `json:"completedCount"`
	PlannedCount   int               `json:"plannedCount"`
	Workouts       []calendarWorkout `json:"workouts"`
}

func (h Handler) Calendar(w http.ResponseWriter, r *http.Request, ownerID int64) error {
	query, err := url.ParseQuery(r.URL.RawQuery)
	month := query.Get("month")
	first, parseErr := time.Parse("2006-01", month)
	if err != nil || len(query["month"]) != 1 || parseErr != nil || first.Year() < 1 {
		httpapi.WriteError(w, http.StatusBadRequest, "invalid_request")
		return nil
	}
	result, err := h.Workouts.Calendar(r.Context(), ownerID, first)
	if err != nil {
		return err
	}
	days := make([]calendarDay, len(result.Days))
	for i, day := range result.Days {
		workouts := make([]calendarWorkout, 0, len(day.Plans)+len(day.Completed))
		for _, plan := range day.Plans {
			goals := make([]calendarGoal, len(plan.Goals))
			for j, goal := range plan.Goals {
				goals[j] = calendarGoal(goal)
			}
			workouts = append(workouts, calendarWorkout{
				ID: plan.ID, Version: plan.Version, Status: "planned", Name: plan.Name,
				calendarPlan: &calendarPlan{Notes: plan.Notes, Exercises: plan.Exercises, Goals: goals},
			})
		}
		for _, completed := range day.Completed {
			summary := calendarResult(completed.Result)
			workouts = append(workouts, calendarWorkout{
				ID: completed.ID, Version: completed.Version, Status: "completed", Name: completed.Name, Result: &summary,
			})
		}
		days[i] = calendarDay{day.Date, len(day.Completed), len(day.Plans), workouts}
	}
	w.Header().Set("Content-Type", "application/json")
	return json.NewEncoder(w).Encode(struct {
		Month          string        `json:"month"`
		CompletedCount int           `json:"completedCount"`
		PlannedCount   int           `json:"plannedCount"`
		Days           []calendarDay `json:"days"`
	}{month, result.CompletedCount, result.PlannedCount, days})
}
