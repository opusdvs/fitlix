package domain

import (
	"errors"
	"regexp"
)

type ExerciseType string

const (
	Strength ExerciseType = "strength"
	Cardio   ExerciseType = "cardio"
)

// Exercise is the catalog information needed by a workout.
type Exercise struct {
	ID           int64
	Name         string
	Type         ExerciseType
	MuscleGroup  string
	IsPersonal   bool
	IsBodyweight bool
	IsArchived   bool
	Note         string
}

type Set struct {
	ID          string
	WeightGrams *int32
	Reps        *int32
	// Older clients omit the flag. Keep the saved mark unless reps were cleared.
	Completed *bool
}

func (s Set) IsCompleted() bool {
	return s.Completed != nil && *s.Completed
}

type CardioResult struct {
	DurationMinutes *int32
	DistanceMeters  *int32
	Completed       bool
}

type WorkoutExercise struct {
	ID       string
	Exercise Exercise
	Sets     []Set
	Cardio   *CardioResult
}

type ExerciseHistory struct {
	Exercise     Exercise
	WorkoutCount int
	Workouts     []HistoryWorkout
}

type HistoryWorkout struct {
	ID      int64
	Date    string
	Name    string
	Results []ExerciseResult
}

type Block struct {
	ID         string
	ExerciseID int64
	// A nil list preserves the stored sets when an older client moves a block.
	Sets []Set
	// Older clients omit cardio when saving the rest of the list.
	Cardio *CardioResult
}

var ErrInvalidExercises = errors.New("invalid workout exercises")
var uuidPattern = regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)

func (b Block) Resolve(item Exercise) (WorkoutExercise, error) {
	if b.ExerciseID != item.ID || (item.Type != Strength && len(b.Sets) != 0) ||
		(item.Type != Cardio && b.Cardio != nil) {
		return WorkoutExercise{}, ErrInvalidExercises
	}
	if item.Type == Cardio && b.Cardio == nil {
		b.Cardio = &CardioResult{}
	}
	return WorkoutExercise{ID: b.ID, Exercise: item, Sets: b.Sets, Cardio: b.Cardio}, nil
}

func (b Block) ForPlan(item Exercise) (PlanExercise, error) {
	if b.ExerciseID != item.ID || item.IsArchived ||
		(item.Type == Cardio) != (b.Cardio != nil) || (item.Type == Strength) != (b.Sets != nil) {
		return PlanExercise{}, ErrInvalidExercises
	}
	return PlanExercise{Block: b, Exercise: item}, nil
}

func ValidateBlocks(blocks []Block, active bool) error {
	seen := make(map[string]bool, len(blocks))
	for _, block := range blocks {
		if block.ExerciseID < 1 || !uuidPattern.MatchString(block.ID) || seen[block.ID] {
			return ErrInvalidExercises
		}
		seen[block.ID] = true
		if c := block.Cardio; c != nil {
			if (c.DurationMinutes != nil && *c.DurationMinutes <= 0) ||
				(c.DistanceMeters != nil && *c.DistanceMeters <= 0) ||
				(c.Completed && (!active || c.DurationMinutes == nil)) {
				return ErrInvalidExercises
			}
		}
		setIDs := make(map[string]bool, len(block.Sets))
		for _, set := range block.Sets {
			if !uuidPattern.MatchString(set.ID) || setIDs[set.ID] ||
				(set.WeightGrams != nil && *set.WeightGrams < 0) || (set.Reps != nil && *set.Reps <= 0) ||
				(set.IsCompleted() && (!active || set.Reps == nil)) {
				return ErrInvalidExercises
			}
			setIDs[set.ID] = true
		}
	}
	return nil
}

// An existing block keeps its saved goal type even if its catalog entry was changed or archived.
func (b Block) ForPlanEdit(item Exercise, saved PlanExercise) (PlanExercise, error) {
	if saved.ID == "" {
		return b.ForPlan(item)
	}
	if b.ExerciseID != saved.ExerciseID || item.ID != b.ExerciseID || (saved.Cardio == nil) != (b.Cardio == nil) {
		return PlanExercise{}, ErrInvalidExercises
	}
	return PlanExercise{Block: b, Exercise: item}, nil
}
