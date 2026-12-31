package app

import (
	"context"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	exercisepg "github.com/opusdvs/fitlix/api/internal/exercises/adapters/postgres"
	exerciseapp "github.com/opusdvs/fitlix/api/internal/exercises/application"
	exercise "github.com/opusdvs/fitlix/api/internal/exercises/domain"
	"github.com/opusdvs/fitlix/api/internal/platform/database"
	workoutpg "github.com/opusdvs/fitlix/api/internal/workouts/adapters/postgres"
	workoutapp "github.com/opusdvs/fitlix/api/internal/workouts/application"
	workout "github.com/opusdvs/fitlix/api/internal/workouts/domain"
)

func newWorkouts(db *pgxpool.Pool) workoutapp.Workouts {
	return workoutapp.Workouts{Store: workoutpg.Store{
		DB: db,
		Catalog: func(tx pgx.Tx) workoutapp.Catalog {
			return workoutCatalog{exercisepg.CatalogTx{Tx: tx}}
		},
	}}
}

func newCatalog(db *pgxpool.Pool) exerciseapp.Catalog {
	return exerciseapp.Catalog{
		Store: exercisepg.Catalog{DB: db},
		Transactions: database.Transactions[exerciseapp.Transaction]{
			DB: db,
			Bind: func(tx pgx.Tx) exerciseapp.Transaction {
				return exerciseapp.Transaction{
					Catalog:  exercisepg.CatalogTx{Tx: tx},
					Workouts: catalogWorkouts{workoutpg.CatalogTx{Tx: tx}},
				}
			},
		},
	}
}

// Translate at the boundary. Workouts never receive favorites or catalog editing rules.
type workoutCatalog struct{ reader exerciseapp.Reader }

func (c workoutCatalog) Lookup(ctx context.Context, ownerID int64, ids []int64) (map[int64]workout.Exercise, error) {
	items, err := c.reader.Lookup(ctx, ownerID, ids)
	if err != nil {
		return nil, err
	}
	result := make(map[int64]workout.Exercise, len(items))
	for _, item := range items {
		entry := workout.Exercise{
			ID: item.ID, Name: item.Name, Type: workout.ExerciseType(item.Type), Note: item.Note,
			IsPersonal: item.IsPersonal, IsBodyweight: item.IsBodyweight, IsArchived: item.IsArchived,
		}
		if item.MuscleGroup != nil {
			entry.MuscleGroup = string(*item.MuscleGroup)
		}
		result[entry.ID] = entry
	}
	return result, nil
}

type catalogWorkouts struct{ workoutapp.CatalogData }

func (w catalogWorkouts) RecentExercises(ctx context.Context, ownerID int64, ids []int64, limit int) ([]exercise.RecentExercise, error) {
	recent, err := w.CatalogData.RecentExercises(ctx, ownerID, ids, limit)
	if err != nil {
		return nil, err
	}
	result := make([]exercise.RecentExercise, len(recent))
	for i, item := range recent {
		result[i] = exercise.RecentExercise(item)
	}
	return result, nil
}

func (w catalogWorkouts) RemoveIncompatibleResults(ctx context.Context, ownerID, id int64, target exercise.ExerciseType) error {
	return w.CatalogData.RemoveIncompatibleResults(ctx, ownerID, id, workout.ExerciseType(target))
}
