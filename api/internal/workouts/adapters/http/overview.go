package workouthttp

import (
	"encoding/json"
	"net/http"
	"net/url"
	"time"

	catalog "github.com/opusdvs/fitlix/api/internal/exercises/domain"
	httpapi "github.com/opusdvs/fitlix/api/internal/platform/http"
)

type weekDay struct {
	Date           string `json:"date"`
	CompletedCount int    `json:"completedCount"`
	PlannedCount   int    `json:"plannedCount"`
}

type workoutWeek struct {
	CompletedCount int       `json:"completedCount"`
	PlannedCount   int       `json:"plannedCount"`
	Days           []weekDay `json:"days"`
}

type overviewExercise struct {
	Name            string `json:"name"`
	SetCount        int64  `json:"setCount"`
	DurationMinutes *int32 `json:"durationMinutes"`
	DistanceMeters  *int32 `json:"distanceMeters"`
}

type overviewPlan struct {
	ID        int64              `json:"id,string"`
	Version   int32              `json:"version"`
	Name      string             `json:"name"`
	Exercises []overviewExercise `json:"exercises"`
}

type overviewProgress struct {
	Position          int                  `json:"position"`
	Name              string               `json:"name"`
	Type              catalog.ExerciseType `json:"type"`
	SetCount          int64                `json:"setCount"`
	CompletedSetCount int64                `json:"completedSetCount"`
	CardioCompleted   bool                 `json:"cardioCompleted"`
}

type overviewActive struct {
	StartedAt time.Time          `json:"startedAt"`
	ID        int64              `json:"id,string"`
	Version   int32              `json:"version"`
	Date      string             `json:"date"`
	Name      string             `json:"name"`
	Exercises []overviewProgress `json:"exercises"`
}

type overviewResult struct {
	Position int          `json:"position"`
	Sets     []summarySet `json:"sets"`
	overviewExercise
}

type overviewCompleted struct {
	ID        int64            `json:"id,string"`
	Version   int32            `json:"version"`
	Date      string           `json:"date"`
	Name      string           `json:"name"`
	Exercises []overviewResult `json:"exercises"`
}

func (h Handler) Overview(w http.ResponseWriter, r *http.Request, ownerID int64) error {
	query, err := url.ParseQuery(r.URL.RawQuery)
	date, parseErr := time.Parse(time.DateOnly, query.Get("date"))
	if err != nil || len(query["date"]) != 1 || parseErr != nil || date.Year() < 1 {
		httpapi.WriteError(w, http.StatusBadRequest, "invalid_request")
		return nil
	}
	result, err := h.Workouts.Overview(r.Context(), ownerID, date)
	if err != nil {
		return err
	}
	days := make([]weekDay, len(result.Week.Days))
	for i, day := range result.Week.Days {
		days[i] = weekDay(day)
	}
	week := workoutWeek{result.Week.CompletedCount, result.Week.PlannedCount, days}
	plans := make([]overviewPlan, len(result.Plans))
	for i, plan := range result.Plans {
		exercises := make([]overviewExercise, len(plan.Exercises))
		for j, exercise := range plan.Exercises {
			exercises[j] = overviewExercise(exercise)
		}
		plans[i] = overviewPlan{plan.ID, plan.Version, plan.Name, exercises}
	}
	var active *overviewActive
	if record := result.ActiveWorkout; record != nil {
		exercises := make([]overviewProgress, len(record.Exercises))
		for i, exercise := range record.Exercises {
			exercises[i] = overviewProgress(exercise)
		}
		active = &overviewActive{record.StartedAt, record.ID, record.Version, record.Date, record.Name, exercises}
	}
	var last *overviewCompleted
	var lastID *int64
	if record := result.LastCompleted; record != nil {
		exercises := make([]overviewResult, len(record.Exercises))
		for i, exercise := range record.Exercises {
			sets := make([]summarySet, len(exercise.Sets))
			for j, set := range exercise.Sets {
				sets[j] = summarySet(set)
			}
			exercises[i] = overviewResult{exercise.Position, sets, overviewExercise(exercise.OverviewExercise)}
		}
		last = &overviewCompleted{record.ID, record.Version, record.Date, record.Name, exercises}
		lastID = &record.ID
	}
	w.Header().Set("Content-Type", "application/json")
	return json.NewEncoder(w).Encode(struct {
		Date             string             `json:"date"`
		HasActiveWorkout bool               `json:"hasActiveWorkout"`
		ActiveWorkout    *overviewActive    `json:"activeWorkout"`
		PlannedCount     int                `json:"plannedCount"`
		Plans            []overviewPlan     `json:"plans"`
		LastCompletedID  *int64             `json:"lastCompletedId,string"`
		LastCompleted    *overviewCompleted `json:"lastCompleted"`
		Week             workoutWeek        `json:"week"`
	}{query.Get("date"), active != nil, active, result.PlannedCount, plans, lastID, last, week})
}
