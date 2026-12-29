package workouthttp

import (
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"time"

	httpapi "github.com/opusdvs/fitlix/api/internal/platform/http"
	"github.com/opusdvs/fitlix/api/internal/workouts/domain"
)

type summarySet struct {
	Number      int    `json:"number"`
	WeightGrams *int32 `json:"weightGrams"`
	Reps        int32  `json:"reps"`
}

type summaryCardio struct {
	DurationMinutes int32  `json:"durationMinutes"`
	DistanceMeters  *int32 `json:"distanceMeters"`
}

type blockResult struct {
	Position int            `json:"position"`
	Sets     []summarySet   `json:"sets,omitempty"`
	Cardio   *summaryCardio `json:"cardio,omitempty"`
}

func blockResultPayload(block domain.ExerciseResult) blockResult {
	item := blockResult{Position: block.Position}
	for _, set := range block.Sets {
		item.Sets = append(item.Sets, summarySet(set))
	}
	if c := block.Cardio; c != nil {
		item.Cardio = &summaryCardio{*c.DurationMinutes, c.DistanceMeters}
	}
	return item
}

type summaryExercise struct {
	blockResult
	ExerciseID       int64              `json:"exerciseId,string"`
	Name             string             `json:"name"`
	IsBodyweight     *bool              `json:"isBodyweight,omitempty"`
	VolumeGramsBySet map[int]string     `json:"volumeGramsBySet,omitempty"`
	Comparison       *summaryComparison `json:"comparison,omitempty"`
}

type summaryComparison struct {
	Date   string            `json:"date"`
	Sets   []setComparison   `json:"sets,omitempty"`
	Cardio *cardioComparison `json:"cardio,omitempty"`
}

type cardioComparison struct {
	Previous             summaryCardio `json:"previous"`
	DurationMinutesDelta int32         `json:"durationMinutesDelta"`
	DistanceMetersDelta  *int32        `json:"distanceMetersDelta"`
}

type setComparison struct {
	Previous         summarySet `json:"previous"`
	WeightGramsDelta *int32     `json:"weightGramsDelta"`
	RepsDelta        int32      `json:"repsDelta"`
}

func comparisonPayload(c *domain.Comparison) *summaryComparison {
	if c == nil {
		return nil
	}
	result := &summaryComparison{Date: c.Date}
	if run := c.Cardio; run != nil {
		result.Cardio = &cardioComparison{summaryCardio(run.Previous), run.DurationMinutesDelta, run.DistanceMetersDelta}
	}
	for _, set := range c.Sets {
		result.Sets = append(result.Sets, setComparison{summarySet(set.Previous), set.WeightGramsDelta, set.RepsDelta})
	}
	return result
}

func (h Handler) Summary(w http.ResponseWriter, r *http.Request, ownerID int64) error {
	id, ok := pathID(r)
	if !ok {
		httpapi.WriteError(w, 400, "invalid_request")
		return nil
	}
	result, err := h.Workouts.Summary(r.Context(), ownerID, id)
	if errors.Is(err, domain.ErrNotFound) {
		httpapi.WriteError(w, 404, "workout_not_found")
		return nil
	}
	if err != nil {
		return err
	}
	w.Header().Set("Content-Type", "application/json")
	return json.NewEncoder(w).Encode(summaryPayload(result))
}

type volumeTotals struct {
	Grams         *string `json:"grams"`
	CountedSets   int     `json:"countedSets"`
	CompletedSets int     `json:"completedSets"`
}

type volumeComparison struct {
	Date string `json:"date"`
	volumeTotals
	DeltaGrams *string `json:"deltaGrams"`
}

type summaryVolume struct {
	volumeTotals
	SkippedSets int               `json:"skippedSets"`
	Comparison  *volumeComparison `json:"comparison,omitempty"`
}

func totalsPayload(volume domain.WorkoutVolume) volumeTotals {
	totals := volumeTotals{CountedSets: volume.CountedSets, CompletedSets: volume.CompletedSets}
	if volume.CountedSets > 0 {
		totals.Grams = new(volume.Grams.String())
	}
	return totals
}

type summaryResponse struct {
	PersonalRecords map[int64]exerciseRecords `json:"personalRecords,omitempty"`
	StartedAt       *time.Time                `json:"startedAt,omitempty"`
	DurationSeconds *int64                    `json:"durationSeconds,omitempty"`
	ID              int64                     `json:"id,string"`
	Status          string                    `json:"status"`
	Date            string                    `json:"date"`
	Name            string                    `json:"name"`
	Notes           string                    `json:"notes"`
	IsFirstWorkout  bool                      `json:"isFirstWorkout"`
	Volume          summaryVolume             `json:"volume"`
	Exercises       []summaryExercise         `json:"exercises"`
	Version         int32                     `json:"version"`
}

func summaryPayload(result domain.Summary) summaryResponse {
	exercises := make([]summaryExercise, len(result.Exercises))
	for i, block := range result.Exercises {
		item := summaryExercise{
			blockResult: blockResultPayload(block),
			ExerciseID:  block.ExerciseID, Name: block.Name,
			Comparison: comparisonPayload(block.Comparison),
		}
		if block.Cardio == nil {
			item.IsBodyweight = &block.IsBodyweight
			item.VolumeGramsBySet = make(map[int]string, len(block.Sets))
			for _, set := range block.Sets {
				if grams, ok := set.VolumeGrams(block.IsBodyweight); ok {
					item.VolumeGramsBySet[set.Number] = strconv.FormatInt(grams, 10)
				}
			}
		}
		exercises[i] = item
	}
	volume := result.Volume()
	response := summaryResponse{
		PersonalRecords: recordsPayload(result.PersonalRecords),
		ID:              result.ID, Status: "completed", Date: result.Date, Name: result.Name, Notes: result.Notes,
		IsFirstWorkout: result.IsFirstWorkout, Exercises: exercises, Version: result.Version,
		Volume: summaryVolume{volumeTotals: totalsPayload(volume), SkippedSets: result.SkippedSets},
	}
	if previous := result.PreviousVolume; previous != nil {
		response.Volume.Comparison = &volumeComparison{Date: previous.Date, volumeTotals: totalsPayload(previous.WorkoutVolume)}
		if delta := volume.DeltaGrams(previous.WorkoutVolume); delta != nil {
			response.Volume.Comparison.DeltaGrams = new(delta.String())
		}
	}
	if result.Timing != nil {
		response.StartedAt = &result.Timing.StartedAt
		response.DurationSeconds = &result.Timing.DurationSeconds
	}
	return response
}

func (h Handler) UpdateSummary(w http.ResponseWriter, r *http.Request, ownerID int64) error {
	id, ok := pathID(r)
	var body map[string]json.RawMessage
	var details domain.Details
	var offset int
	var items []map[string]json.RawMessage
	if !ok || !httpapi.DecodeJSONLimit(w, r, &body, maxWorkoutBytes) ||
		!field(body, "version", &details.Version) || !field(body, "utcOffsetMinutes", &offset) ||
		!field(body, "date", &details.Date) || !field(body, "name", &details.Name) ||
		!field(body, "notes", &details.Notes) || !field(body, "exercises", &items) || len(body) != 0 {
		httpapi.WriteError(w, 400, "invalid_request")
		return nil
	}
	results, ok := readResults(items)
	if !ok {
		httpapi.WriteError(w, 400, "invalid_request")
		return nil
	}
	result, err := h.Workouts.UpdateSummary(r.Context(), ownerID, id, offset, details, results)
	if err != nil {
		return writeSummaryError(w, result, err)
	}
	w.Header().Set("Content-Type", "application/json")
	return json.NewEncoder(w).Encode(summaryPayload(result))
}

func (h Handler) DeleteSummary(w http.ResponseWriter, r *http.Request, ownerID int64) error {
	id, version, valid := deleteParams(r)
	if !valid {
		httpapi.WriteError(w, 400, "invalid_request")
		return nil
	}
	result, err := h.Workouts.DeleteSummary(r.Context(), ownerID, id, version)
	if err != nil {
		return writeSummaryError(w, result, err)
	}
	w.WriteHeader(http.StatusNoContent)
	return nil
}

func writeSummaryError(w http.ResponseWriter, result domain.Summary, err error) error {
	switch {
	case errors.Is(err, domain.ErrInvalidDetails), errors.Is(err, domain.ErrInvalidOffset), errors.Is(err, domain.ErrInvalidExercises):
		httpapi.WriteError(w, 400, "invalid_request")
	case errors.Is(err, domain.ErrNotFound):
		httpapi.WriteError(w, 404, "workout_not_found")
	case errors.Is(err, domain.ErrConflict):
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusConflict)
		return json.NewEncoder(w).Encode(struct {
			Code    string          `json:"code"`
			Summary summaryResponse `json:"summary"`
		}{"summary_conflict", summaryPayload(result)})
	default:
		return err
	}
	return nil
}

func readResults(items []map[string]json.RawMessage) ([]domain.ExerciseResult, bool) {
	results := make([]domain.ExerciseResult, len(items))
	for i, item := range items {
		if !field(item, "position", &results[i].Position) || len(item) != 1 {
			return nil, false
		}
		if item["cardio"] != nil {
			var fields map[string]json.RawMessage
			cardio := &domain.CardioResult{Completed: true}
			if !field(item, "cardio", &fields) || !field(fields, "durationMinutes", &cardio.DurationMinutes) ||
				len(fields) != 1 || json.Unmarshal(fields["distanceMeters"], &cardio.DistanceMeters) != nil {
				return nil, false
			}
			results[i].Cardio = cardio
			continue
		}
		var sets []map[string]json.RawMessage
		if !field(item, "sets", &sets) || len(sets) == 0 {
			return nil, false
		}
		for _, fields := range sets {
			var set domain.SetResult
			if !field(fields, "number", &set.Number) || !field(fields, "reps", &set.Reps) ||
				len(fields) != 1 || json.Unmarshal(fields["weightGrams"], &set.WeightGrams) != nil {
				return nil, false
			}
			results[i].Sets = append(results[i].Sets, set)
		}
	}
	return results, len(results) > 0
}
