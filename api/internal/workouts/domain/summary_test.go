package domain_test

import (
	"testing"

	"github.com/opusdvs/fitlix/api/internal/workouts/domain"
)

func TestSummaryVolume(t *testing.T) {
	maxSet := domain.SetResult{WeightGrams: new(int32(2147483647)), Reps: 2147483647}
	for _, tc := range []struct {
		name      string
		exercises []domain.ExerciseResult
		grams     string
		counted   int
		completed int
	}{
		{"only cardio", []domain.ExerciseResult{{Cardio: &domain.CardioResult{Completed: true}}}, "0", 0, 0},
		{"missing weight and explicit zero", []domain.ExerciseResult{
			{Sets: []domain.SetResult{{Reps: 10}, {WeightGrams: new(int32(0)), Reps: 5}}},
		}, "0", 1, 2},
		{"added weight across repeated blocks", []domain.ExerciseResult{
			{ExerciseID: 11, IsBodyweight: true, Sets: []domain.SetResult{{Reps: 10}, {WeightGrams: new(int32(2500)), Reps: 8}}},
			{ExerciseID: 11, IsBodyweight: true, Sets: []domain.SetResult{{WeightGrams: new(int32(1250)), Reps: 5}}},
		}, "26250", 3, 3},
		{"sum beyond int64", []domain.ExerciseResult{
			{Sets: []domain.SetResult{maxSet, maxSet, maxSet}},
		}, "13835058042397261827", 3, 3},
	} {
		t.Run(tc.name, func(t *testing.T) {
			got := domain.Summary{Exercises: tc.exercises}.Volume()
			if got.Grams.String() != tc.grams || got.CountedSets != tc.counted || got.CompletedSets != tc.completed {
				t.Fatalf("got %s g from %d of %d sets", got.Grams.String(), got.CountedSets, got.CompletedSets)
			}
		})
	}
}

func TestVolumeDeltaRequiresCompleteTotalsOnBothSides(t *testing.T) {
	large := domain.SetResult{WeightGrams: new(int32(2147483647)), Reps: 2147483647}
	unweighted := domain.SetResult{Reps: 8}
	volume := func(bodyweight bool, sets ...domain.SetResult) domain.WorkoutVolume {
		return domain.Summary{Exercises: []domain.ExerciseResult{{IsBodyweight: bodyweight, Sets: sets}}}.Volume()
	}
	zero := volume(true, unweighted)
	total := volume(false, large, large, large)
	if got := zero.DeltaGrams(total); got == nil || got.String() != "-13835058042397261827" {
		t.Fatalf("zero added weight is known and the difference must stay exact, got %v", got)
	}
	for _, incomplete := range []domain.WorkoutVolume{
		volume(false), volume(false, unweighted), volume(false, large, unweighted),
	} {
		if incomplete.DeltaGrams(total) != nil || total.DeltaGrams(incomplete) != nil {
			t.Fatalf("cannot compare %d of %d completed sets", incomplete.CountedSets, incomplete.CompletedSets)
		}
	}
}
