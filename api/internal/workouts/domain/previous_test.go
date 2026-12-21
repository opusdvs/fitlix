package domain_test

import (
	"reflect"
	"testing"

	catalog "github.com/opusdvs/fitlix/api/internal/exercises/domain"
	"github.com/opusdvs/fitlix/api/internal/workouts/domain"
)

func TestMatchPrevious(t *testing.T) {
	exercise := catalog.Exercise{ID: 1, Type: catalog.Strength}
	workout := domain.ActiveWorkout{Exercises: []domain.WorkoutExercise{
		{ID: "skipped", Exercise: exercise, Sets: []domain.Set{{ID: "first"}}},
		{ID: "added", Exercise: exercise, Sets: []domain.Set{{ID: "first"}, {ID: "second"}}},
		{ID: "extra", Exercise: exercise, Sets: []domain.Set{{ID: "first"}}},
	}}
	copied := map[string]*domain.Performance{"skipped": {}}
	history := map[domain.Occurrence]*domain.Performance{
		{ExerciseID: 1, Number: 1}: {Date: "2025-01-02", Sets: []domain.SetResult{{Number: 1, Reps: 8}}},
		{ExerciseID: 1, Number: 2}: {Date: "2025-01-02", Sets: []domain.SetResult{{Number: 2, Reps: 9}, {Number: 3, Reps: 7}}},
	}
	want := []domain.PreviousResult{{BlockID: "added", Date: "2025-01-02", Sets: []domain.PreviousSet{{ID: "second", Reps: 9}}}}
	if got := workout.MatchPrevious(copied, history); !reflect.DeepEqual(got, want) {
		t.Fatalf("got %+v, want %+v", got, want)
	}
}
