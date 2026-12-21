package domain

// PreviousResult references the recording's own UUIDs, never the positions of
// the source rows. It is not part of an editable block or its completion state.
type PreviousResult struct {
	BlockID string
	Date    string
	Sets    []PreviousSet
	Cardio  *PreviousCardio
}

type PreviousSet struct {
	ID          string
	WeightGrams *int32
	Reps        int32
}

type PreviousCardio struct {
	DurationMinutes int32
	DistanceMeters  *int32
}

type Occurrence struct {
	ExerciseID int64
	Number     int
}

// Performance keeps the original gaps. For a repeat the stored set UUIDs
// have already been matched to their current positions.
type Performance struct {
	Date   string
	Sets   []SetResult
	Cardio *PreviousCardio
}

// MatchPrevious never fills gaps in a copied block from a different workout.
func (w ActiveWorkout) MatchPrevious(copied map[string]*Performance, history map[Occurrence]*Performance) []PreviousResult {
	counts := make(map[int64]int)
	var results []PreviousResult
	for _, block := range w.Exercises {
		id := block.Exercise.ID
		counts[id]++
		source := copied[block.ID]
		if source == nil {
			source = history[Occurrence{ExerciseID: id, Number: counts[id]}]
		}
		if source == nil || (source.Cardio != nil) != (block.Cardio != nil) {
			continue
		}
		result := PreviousResult{BlockID: block.ID, Date: source.Date, Cardio: source.Cardio}
		for _, set := range source.Sets {
			if set.Number > 0 && set.Number <= len(block.Sets) {
				result.Sets = append(result.Sets, PreviousSet{
					ID: block.Sets[set.Number-1].ID, WeightGrams: set.WeightGrams, Reps: set.Reps,
				})
			}
		}
		if len(result.Sets) > 0 || result.Cardio != nil {
			results = append(results, result)
		}
	}
	return results
}
