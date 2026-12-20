package workouthttp

import (
	"encoding/json"
	"net/http"
	"net/url"
	"time"

	httpapi "github.com/opusdvs/fitlix/api/internal/platform/http"
)

type calendarDay struct {
	Date           string `json:"date"`
	CompletedCount int64  `json:"completedCount"`
	PlannedCount   int64  `json:"plannedCount"`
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
		days[i] = calendarDay(day)
	}
	w.Header().Set("Content-Type", "application/json")
	return json.NewEncoder(w).Encode(struct {
		Month          string        `json:"month"`
		CompletedCount int64         `json:"completedCount"`
		PlannedCount   int64         `json:"plannedCount"`
		Days           []calendarDay `json:"days"`
	}{month, result.CompletedCount, result.PlannedCount, days})
}
