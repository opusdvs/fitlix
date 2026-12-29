package postgres

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"
	catalog "github.com/opusdvs/fitlix/api/internal/exercises/domain"
)

func (Store) RecentExercises(ctx context.Context, tx pgx.Tx, ownerID int64, visibleIDs []int64, workoutLimit int) ([]catalog.RecentExercise, error) {
	rows, err := tx.Query(ctx, `
		WITH recent AS (
			SELECT id, workout_date FROM workouts.workouts
			WHERE owner_id=$1 AND status='completed'
			ORDER BY workout_date DESC, id DESC LIMIT $3
		), latest AS (
			SELECT DISTINCT ON (b.exercise_id) b.exercise_id, w.workout_date, w.id, b.position
			FROM recent w JOIN workouts.workout_exercises b ON b.workout_id=w.id
			WHERE b.exercise_id=ANY($2::bigint[]) AND (
				EXISTS (SELECT FROM workouts.workout_sets s
					WHERE s.workout_id=w.id AND s.block_id=b.id AND s.completed)
				OR EXISTS (SELECT FROM workouts.workout_cardio_results c
					WHERE c.workout_id=w.id AND c.block_id=b.id AND c.completed)
			)
			ORDER BY b.exercise_id, w.workout_date DESC, w.id DESC, b.position
		)
		SELECT exercise_id, workout_date FROM latest
		ORDER BY workout_date DESC, id DESC, position`, ownerID, visibleIDs, workoutLimit)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (catalog.RecentExercise, error) {
		var id int64
		var date time.Time
		err := row.Scan(&id, &date)
		return catalog.RecentExercise{ExerciseID: id, Date: date.Format(time.DateOnly)}, err
	})
}
