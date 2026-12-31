package exercisehttp

import (
	"encoding/json"
	"errors"
	"net/http"
	"strconv"

	"github.com/opusdvs/fitlix/api/internal/exercises/application"
	"github.com/opusdvs/fitlix/api/internal/exercises/domain"
	httpapi "github.com/opusdvs/fitlix/api/internal/platform/http"
)

type Handler struct{ Catalog application.Catalog }

func (h Handler) Register(handle httpapi.SessionRoutes) {
	handle("GET /api/v1/exercises", h.List)
	handle("POST /api/v1/exercises", h.Create)
	handle("PUT /api/v1/exercises/{id}", h.Update)
	handle("DELETE /api/v1/exercises/{id}", h.Archive)
	handle("PUT /api/v1/exercises/{id}/archive", h.Archive)
	handle("PUT /api/v1/exercises/{id}/favorite", h.SetFavorite)
	handle("PUT /api/v1/exercises/{id}/note", h.ChangeNote)
	handle("DELETE /api/v1/exercises/{id}/note", h.ChangeNote)
}

type exercise struct {
	ID           int64               `json:"id,string"`
	Name         string              `json:"name"`
	Type         domain.ExerciseType `json:"type"`
	MuscleGroup  *domain.MuscleGroup `json:"muscleGroup,omitempty"`
	IsPersonal   bool                `json:"isPersonal"`
	IsBodyweight bool                `json:"isBodyweight,omitempty"`
	IsFavorite   bool                `json:"isFavorite,omitempty"`
	Note         string              `json:"note,omitempty"`
}

func response(item domain.Exercise) exercise {
	return exercise{
		ID: item.ID, Name: item.Name, Type: item.Type, MuscleGroup: item.MuscleGroup, Note: item.Note,
		IsPersonal: item.IsPersonal, IsBodyweight: item.IsBodyweight, IsFavorite: item.IsFavorite,
	}
}

func (h Handler) List(w http.ResponseWriter, r *http.Request, ownerID int64) error {
	catalog, err := h.Catalog.List(r.Context(), ownerID)
	if err != nil {
		return err
	}
	result := make([]exercise, len(catalog.Items))
	for i, item := range catalog.Items {
		result[i] = response(item)
	}
	type recentExercise struct {
		ExerciseID int64  `json:"exerciseId,string"`
		Date       string `json:"date"`
	}
	recent := make([]recentExercise, len(catalog.Recent))
	for i, item := range catalog.Recent {
		recent[i] = recentExercise(item)
	}
	w.Header().Set("Content-Type", "application/json")
	return json.NewEncoder(w).Encode(struct {
		Exercises []exercise       `json:"exercises"`
		Recent    []recentExercise `json:"recent,omitempty"`
	}{Exercises: result, Recent: recent})
}

func readDraft(w http.ResponseWriter, r *http.Request) (domain.Draft, bool) {
	// An explicit null is invalid even for cardio, where the field must be absent.
	var body map[string]*string
	if !httpapi.DecodeJSON(w, r, &body) || body["name"] == nil || body["type"] == nil {
		return domain.Draft{}, false
	}
	draft := domain.Draft{Name: *body["name"], Type: domain.ExerciseType(*body["type"])}
	if len(body) == 3 && body["muscleGroup"] != nil {
		draft.MuscleGroup = (*domain.MuscleGroup)(body["muscleGroup"])
	} else if len(body) != 2 {
		return domain.Draft{}, false
	}
	return draft, true
}

func writeError(w http.ResponseWriter, err error) error {
	switch {
	case errors.Is(err, domain.ErrInvalidExercise):
		httpapi.WriteError(w, 400, "invalid_request")
	case errors.Is(err, domain.ErrExerciseNotFound):
		httpapi.WriteError(w, 404, "exercise_not_found")
	case errors.Is(err, domain.ErrExerciseExists):
		httpapi.WriteError(w, 409, "exercise_exists")
	default:
		return err
	}
	return nil
}

func (h Handler) Create(w http.ResponseWriter, r *http.Request, ownerID int64) error {
	draft, ok := readDraft(w, r)
	if !ok {
		return writeError(w, domain.ErrInvalidExercise)
	}
	item, created, err := h.Catalog.Create(r.Context(), ownerID, draft)
	if err != nil {
		return writeError(w, err)
	}
	w.Header().Set("Content-Type", "application/json")
	if !created {
		w.WriteHeader(http.StatusConflict)
		return json.NewEncoder(w).Encode(struct {
			Code     string   `json:"code"`
			Exercise exercise `json:"exercise"`
		}{Code: "exercise_exists", Exercise: response(item)})
	}
	w.WriteHeader(http.StatusCreated)
	return json.NewEncoder(w).Encode(response(item))
}

func exerciseID(r *http.Request) (int64, bool) {
	raw := r.PathValue("id")
	id, err := strconv.ParseInt(raw, 10, 64)
	return id, err == nil && id > 0 && raw == strconv.FormatInt(id, 10)
}

func (h Handler) Update(w http.ResponseWriter, r *http.Request, ownerID int64) error {
	id, valid := exerciseID(r)
	draft, ok := readDraft(w, r)
	if !valid || !ok {
		return writeError(w, domain.ErrInvalidExercise)
	}
	item, err := h.Catalog.Update(r.Context(), ownerID, id, draft)
	if err != nil {
		return writeError(w, err)
	}
	w.Header().Set("Content-Type", "application/json")
	return json.NewEncoder(w).Encode(response(item))
}

func (h Handler) SetFavorite(w http.ResponseWriter, r *http.Request, ownerID int64) error {
	id, valid := exerciseID(r)
	var body map[string]*bool
	if !valid || !httpapi.DecodeJSON(w, r, &body) || len(body) != 1 || body["isFavorite"] == nil {
		return writeError(w, domain.ErrInvalidExercise)
	}
	if err := h.Catalog.SetFavorite(r.Context(), ownerID, id, *body["isFavorite"]); err != nil {
		return writeError(w, err)
	}
	w.WriteHeader(http.StatusNoContent)
	return nil
}

func (h Handler) ChangeNote(w http.ResponseWriter, r *http.Request, ownerID int64) error {
	id, valid := exerciseID(r)
	if !valid {
		return writeError(w, domain.ErrInvalidExercise)
	}
	var note *string
	if r.Method == http.MethodPut {
		var body map[string]*string
		// Allow 2,000 Unicode characters even when JSON uses surrogate pairs.
		if !httpapi.DecodeJSONLimit(w, r, &body, 32<<10) || len(body) != 1 || body["note"] == nil {
			return writeError(w, domain.ErrInvalidExercise)
		}
		note = body["note"]
	} else if r.Method != http.MethodDelete || r.ContentLength != 0 {
		return writeError(w, domain.ErrInvalidExercise)
	}
	if err := h.Catalog.ChangeNote(r.Context(), ownerID, id, note); err != nil {
		return writeError(w, err)
	}
	w.WriteHeader(http.StatusNoContent)
	return nil
}

func (h Handler) Archive(w http.ResponseWriter, r *http.Request, ownerID int64) error {
	id, valid := exerciseID(r)
	if !valid || r.ContentLength != 0 {
		return writeError(w, domain.ErrInvalidExercise)
	}
	if err := h.Catalog.Archive(r.Context(), ownerID, id); err != nil {
		return writeError(w, err)
	}
	w.WriteHeader(http.StatusNoContent)
	return nil
}
