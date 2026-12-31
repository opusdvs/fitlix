package application

import (
	"context"

	"github.com/opusdvs/fitlix/api/internal/workouts/domain"
)

// Catalog resolves a batch for the current owner, including archived entries
// still referenced by saved workouts. An inaccessible ID has no entry.
type Catalog interface {
	Lookup(ctx context.Context, ownerID int64, ids []int64) (map[int64]domain.Exercise, error)
}

type RecentExercise struct {
	ExerciseID int64
	Date       string
}

// CatalogData participates in the transaction opened by a catalog operation.
type CatalogData interface {
	RecentExercises(ctx context.Context, ownerID int64, visibleIDs []int64, workoutLimit int) ([]RecentExercise, error)
	LockActive(ctx context.Context, ownerID int64) error
	RemoveIncompatibleResults(ctx context.Context, ownerID, exerciseID int64, target domain.ExerciseType) error
}
