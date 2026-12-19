package workouthttp

import (
	"encoding/json"
	"errors"
	"net/http"
	"time"

	httpapi "github.com/opusdvs/fitlix/api/internal/platform/http"
	"github.com/opusdvs/fitlix/api/internal/workouts/application"
	"github.com/opusdvs/fitlix/api/internal/workouts/domain"
)

type Handler struct{ Workouts application.Workouts }

func writeActive(w http.ResponseWriter, workout domain.ActiveWorkout, status int) error {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	return json.NewEncoder(w).Encode(struct {
		ID        int64     `json:"id,string"`
		Status    string    `json:"status"`
		Date      string    `json:"date"`
		StartedAt time.Time `json:"startedAt"`
	}{workout.ID, "active", workout.Date, workout.StartedAt})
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
	// Match the exact, case-sensitive OpenAPI field and distinguish zero from null.
	var body map[string]*int
	if !httpapi.DecodeJSON(w, r, &body) || len(body) != 1 || body["utcOffsetMinutes"] == nil {
		httpapi.WriteError(w, http.StatusBadRequest, "invalid_request")
		return nil
	}
	workout, created, err := h.Workouts.Start(r.Context(), ownerID, *body["utcOffsetMinutes"])
	if errors.Is(err, domain.ErrInvalidOffset) {
		httpapi.WriteError(w, http.StatusBadRequest, "invalid_request")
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
