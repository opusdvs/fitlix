package domain

import (
	"math/big"
	"time"
)

func (d Details) ValidateSummaryEdit(now time.Time, offset int) error {
	local, err := localTime(now, offset)
	if err != nil {
		return err
	}
	return d.Validate(now, local)
}

type WorkoutTiming struct {
	StartedAt       time.Time
	DurationSeconds int64
}

type Summary struct {
	Details
	PersonalRecords map[int64]*ExerciseRecords
	Timing          *WorkoutTiming
	ID              int64
	IsFirstWorkout  bool
	SkippedSets     int
	PreviousVolume  *PreviousVolume
	Exercises       []ExerciseResult
}

type PreviousVolume struct {
	Date string
	WorkoutVolume
}

type WorkoutVolume struct {
	Grams         big.Int
	CountedSets   int
	CompletedSets int
}

func (v WorkoutVolume) DeltaGrams(previous WorkoutVolume) *big.Int {
	if v.CountedSets == 0 || v.CountedSets != v.CompletedSets ||
		previous.CountedSets == 0 || previous.CountedSets != previous.CompletedSets {
		return nil
	}
	return new(big.Int).Sub(&v.Grams, &previous.Grams)
}

func (s SetResult) VolumeGrams(bodyweight bool) (int64, bool) {
	if s.WeightGrams == nil {
		// A blank bodyweight set was performed without extra load.
		return 0, bodyweight
	}
	return int64(*s.WeightGrams) * int64(s.Reps), true
}

// Summary contains only completed results. Each product fits in int64,
// but the sum of several valid sets can exceed it.
func (s Summary) Volume() WorkoutVolume {
	var volume WorkoutVolume
	for _, block := range s.Exercises {
		volume.CompletedSets += len(block.Sets)
		for _, set := range block.Sets {
			if grams, ok := set.VolumeGrams(block.IsBodyweight); ok {
				volume.CountedSets++
				volume.Grams.Add(&volume.Grams, big.NewInt(grams))
			}
		}
	}
	return volume
}

type ExerciseResult struct {
	ExerciseID   int64
	Position     int
	Name         string
	IsBodyweight bool
	Sets         []SetResult
	Cardio       *CardioResult
	Comparison   *Comparison
}

type SetResult struct {
	Number      int
	WeightGrams *int32
	Reps        int32
}

// ValidateResults keeps the structure recorded at completion, including gaps
// left by skipped sets and repeated occurrences of the same exercise.
func (s Summary) ValidateResults(results []ExerciseResult) error {
	if len(results) == 0 || len(s.Exercises) != len(results) {
		return ErrInvalidExercises
	}
	for i, result := range results {
		saved := s.Exercises[i]
		if result.Position != saved.Position || len(result.Sets) != len(saved.Sets) ||
			(result.Cardio == nil) != (saved.Cardio == nil) {
			return ErrInvalidExercises
		}
		if c := result.Cardio; c != nil {
			if c.DurationMinutes == nil || *c.DurationMinutes < 1 || (c.DistanceMeters != nil && *c.DistanceMeters < 1) {
				return ErrInvalidExercises
			}
		}
		for j, set := range result.Sets {
			if set.Number != saved.Sets[j].Number || set.Reps < 1 || (set.WeightGrams != nil && *set.WeightGrams < 0) {
				return ErrInvalidExercises
			}
		}
	}
	return nil
}
