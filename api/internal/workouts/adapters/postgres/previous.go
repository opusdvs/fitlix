package postgres

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/opusdvs/fitlix/api/internal/workouts/domain"
)

func loadPrevious(ctx context.Context, tx pgx.Tx, ownerID int64, workout *domain.ActiveWorkout) error {
	if len(workout.Exercises) == 0 {
		return nil
	}
	copied := make(map[string]*domain.Performance)
	if workout.SourceWorkout != nil {
		if err := loadRepeatResults(ctx, tx, workout.ID, workout.SourceWorkout.Date, copied); err != nil {
			return err
		}
	}
	history := make(map[domain.Occurrence]*domain.Performance)
	kinds := make(map[int64]bool)
	for _, block := range workout.Exercises {
		id := block.Exercise.ID
		if copied[block.ID] == nil && (block.Cardio != nil || len(block.Sets) > 0) {
			kinds[id] = block.Cardio != nil
		}
	}
	if err := loadHistory(ctx, tx, ownerID, workout.ID, workout.Date, kinds, history); err != nil {
		return err
	}
	workout.PreviousResults = workout.MatchPrevious(copied, history)
	return nil
}

type metrics struct {
	position                      *int
	weight, reps, minutes, meters *int32
}

func (m metrics) addTo(result *domain.Performance) {
	if m.minutes != nil {
		result.Cardio = &domain.PreviousCardio{DurationMinutes: *m.minutes, DistanceMeters: m.meters}
	}
	if m.reps != nil {
		result.Sets = append(result.Sets, domain.SetResult{Number: *m.position, WeightGrams: m.weight, Reps: *m.reps})
	}
}

func loadRepeatResults(ctx context.Context, tx pgx.Tx, workoutID int64, sourceDate string, copied map[string]*domain.Performance) error {
	rows, err := tx.Query(ctx, `
		SELECT b.block_id::text, current_set.position, s.weight_grams, s.reps, b.duration_minutes, b.distance_meters
		FROM workouts.repeat_blocks b
		JOIN workouts.workout_exercises e ON e.workout_id=b.workout_id AND e.id=b.block_id AND e.exercise_id=b.exercise_id
		LEFT JOIN workouts.workout_sets current_set ON current_set.workout_id=b.workout_id AND current_set.block_id=b.block_id
		LEFT JOIN workouts.repeat_sets s ON s.workout_id=b.workout_id AND s.block_id=b.block_id AND s.set_id=current_set.id
		WHERE b.workout_id=$1 ORDER BY b.block_id, current_set.position`, workoutID)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var blockID string
		var m metrics
		if err := rows.Scan(&blockID, &m.position, &m.weight, &m.reps, &m.minutes, &m.meters); err != nil {
			return err
		}
		if copied[blockID] == nil {
			copied[blockID] = &domain.Performance{Date: sourceDate}
		}
		m.addTo(copied[blockID])
	}
	return rows.Err()
}

// Pick one compatible workout per exercise before numbering all its blocks,
// including skipped ones, so gaps never shift later results.
func loadHistory(ctx context.Context, tx pgx.Tx, ownerID, workoutID int64, date string, kinds map[int64]bool, history map[domain.Occurrence]*domain.Performance) error {
	if len(kinds) == 0 {
		return nil
	}
	var ids []int64
	var cardio []bool
	for id, isCardio := range kinds {
		ids = append(ids, id)
		cardio = append(cardio, isCardio)
	}
	rows, err := tx.Query(ctx, `
		WITH latest AS (
			SELECT input.exercise_id, last.id, last.workout_date
			FROM unnest($3::bigint[], $4::boolean[]) AS input(exercise_id, cardio)
			CROSS JOIN LATERAL (
				SELECT w.id, w.workout_date FROM workouts.workouts w
				WHERE w.owner_id=$1 AND w.status='completed' AND (w.workout_date, w.id) < ($2, $5)
				AND EXISTS (
					SELECT FROM workouts.workout_exercises b
					WHERE b.workout_id=w.id AND b.exercise_id=input.exercise_id
					AND CASE WHEN input.cardio THEN EXISTS (
						SELECT FROM workouts.workout_cardio_results c
						WHERE c.workout_id=w.id AND c.block_id=b.id AND c.completed
					) ELSE EXISTS (
						SELECT FROM workouts.workout_sets s
						WHERE s.workout_id=w.id AND s.block_id=b.id AND s.completed
					) END
				)
				ORDER BY w.workout_date DESC, w.id DESC LIMIT 1
			) last
		), numbered AS (
			SELECT b.*, latest.workout_date, row_number() OVER (PARTITION BY b.exercise_id ORDER BY b.position) AS occurrence
			FROM latest JOIN workouts.workout_exercises b ON b.workout_id=latest.id AND b.exercise_id=latest.exercise_id
		)
		SELECT b.exercise_id, b.occurrence, b.workout_date, s.position, s.weight_grams, s.reps, c.duration_minutes, c.distance_meters
		FROM numbered b
		LEFT JOIN workouts.workout_sets s ON s.workout_id=b.workout_id AND s.block_id=b.id AND s.completed
		LEFT JOIN workouts.workout_cardio_results c ON c.workout_id=b.workout_id AND c.block_id=b.id AND c.completed
		WHERE s.completed OR c.completed
		ORDER BY b.exercise_id, b.occurrence, s.position`, ownerID, date, ids, cardio, workoutID)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var key domain.Occurrence
		var performed time.Time
		var m metrics
		if err := rows.Scan(&key.ExerciseID, &key.Number, &performed, &m.position, &m.weight, &m.reps, &m.minutes, &m.meters); err != nil {
			return err
		}
		if history[key] == nil {
			history[key] = &domain.Performance{Date: performed.Format(time.DateOnly)}
		}
		m.addTo(history[key])
	}
	return rows.Err()
}
