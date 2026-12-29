package postgres

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/opusdvs/fitlix/api/internal/workouts/domain"
)

// Records follow the owner's actual history, not the snapshot used to repeat a workout.
func loadPersonalRecords(ctx context.Context, tx pgx.Tx, ownerID int64, current *domain.Summary) error {
	var ids []int64
	for _, block := range current.Exercises {
		if len(block.Sets) > 0 {
			ids = append(ids, block.ExerciseID)
		}
	}
	if len(ids) == 0 {
		return nil
	}
	rows, err := tx.Query(ctx, `
		WITH daily AS (
			SELECT b.exercise_id, w.workout_date, max(s.weight_grams) AS weight, max(s.reps) AS reps
			FROM workouts.workouts w
			JOIN workouts.workout_exercises b ON b.workout_id=w.id
			JOIN workouts.workout_sets s ON s.workout_id=w.id AND s.block_id=b.id
			WHERE w.owner_id=$1 AND w.status='completed' AND (w.workout_date, w.id) < ($2, $3)
			  AND b.exercise_id=ANY($4::bigint[]) AND s.completed
			GROUP BY b.exercise_id, w.workout_date
		), weights AS (
			SELECT DISTINCT ON (exercise_id) exercise_id, weight, workout_date
			FROM daily WHERE weight IS NOT NULL
			ORDER BY exercise_id, weight DESC, workout_date
		)
		SELECT DISTINCT ON (d.exercise_id) d.exercise_id, d.reps, d.workout_date, w.weight, w.workout_date
		FROM daily d LEFT JOIN weights w USING (exercise_id)
		ORDER BY d.exercise_id, d.reps DESC, d.workout_date`, ownerID, current.Date, current.ID, ids)
	if err != nil {
		return err
	}
	defer rows.Close()
	previous := make(map[int64]*domain.ExerciseRecords)
	for rows.Next() {
		var id int64
		var reps int32
		var repsDate time.Time
		var weight *int32
		var weightDate *time.Time
		if err := rows.Scan(&id, &reps, &repsDate, &weight, &weightDate); err != nil {
			return err
		}
		records := &domain.ExerciseRecords{
			Reps: domain.PersonalRecord{PreviousValue: reps, PreviousDate: repsDate.Format(time.DateOnly)},
		}
		if weight != nil {
			records.WeightGrams = &domain.PersonalRecord{PreviousValue: *weight, PreviousDate: weightDate.Format(time.DateOnly)}
		}
		previous[id] = records
	}
	if err := rows.Err(); err != nil {
		return err
	}
	current.MarkRecords(previous)
	return nil
}
