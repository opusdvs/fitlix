package postgres

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/opusdvs/fitlix/api/internal/workouts/domain"
)

// The catalog only needs the count. Stop at the first matching block per workout.
const countPerformedWorkouts = `
	SELECT count(*)
	FROM workouts.workouts w
	WHERE w.owner_id=$1 AND w.status='completed' AND EXISTS (
		SELECT FROM workouts.workout_exercises b
		WHERE b.workout_id=w.id AND b.exercise_id=$2 AND (
			EXISTS (SELECT FROM workouts.workout_sets s
				WHERE s.workout_id=w.id AND s.block_id=b.id AND s.completed)
			OR EXISTS (SELECT FROM workouts.workout_cardio_results c
				WHERE c.workout_id=w.id AND c.block_id=b.id AND c.completed)
		)
	)`

func (s Store) ExerciseHistory(ctx context.Context, ownerID, exerciseID int64, countOnly bool) (history domain.ExerciseHistory, err error) {
	err = pgx.BeginTxFunc(ctx, s.DB, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly}, func(tx pgx.Tx) error {
		items, err := s.Catalog.Lookup(ctx, tx, ownerID, []int64{exerciseID})
		if err != nil {
			return err
		}
		item, ok := items[exerciseID]
		if !ok {
			return domain.ErrNotFound
		}
		history.Exercise = item
		if countOnly {
			return tx.QueryRow(ctx, countPerformedWorkouts, ownerID, exerciseID).Scan(&history.WorkoutCount)
		}
		// Read both kinds of results. Personal exercises can change type after completion.
		rows, err := tx.Query(ctx, `
			SELECT w.id, w.workout_date, w.name, b.position,
				s.position, s.weight_grams, s.reps, c.duration_minutes, c.distance_meters
			FROM workouts.workouts w
			JOIN workouts.workout_exercises b ON b.workout_id=w.id AND b.exercise_id=$2
			LEFT JOIN workouts.workout_sets s ON s.workout_id=w.id AND s.block_id=b.id AND s.completed
			LEFT JOIN workouts.workout_cardio_results c ON c.workout_id=w.id AND c.block_id=b.id AND c.completed
			WHERE w.owner_id=$1 AND w.status='completed' AND (s.completed OR c.completed)
			ORDER BY w.workout_date DESC, w.id DESC, b.position, s.position`, ownerID, exerciseID)
		if err != nil {
			return err
		}
		defer rows.Close()
		var workout *domain.HistoryWorkout
		for rows.Next() {
			var id int64
			var date time.Time
			var name string
			var position int
			var m metrics
			if err := rows.Scan(&id, &date, &name, &position, &m.position, &m.weight, &m.reps, &m.minutes, &m.meters); err != nil {
				return err
			}
			if workout == nil || workout.ID != id {
				history.Workouts = append(history.Workouts, domain.HistoryWorkout{ID: id, Date: date.Format(time.DateOnly), Name: name})
				workout = &history.Workouts[len(history.Workouts)-1]
			}
			if n := len(workout.Results); n == 0 || workout.Results[n-1].Position != position {
				workout.Results = append(workout.Results, domain.ExerciseResult{Position: position, ExerciseID: exerciseID})
			}
			m.addCompletedTo(&workout.Results[len(workout.Results)-1])
		}
		history.WorkoutCount = len(history.Workouts)
		return rows.Err()
	})
	return
}
