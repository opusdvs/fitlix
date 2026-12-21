package postgres

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/opusdvs/fitlix/api/internal/workouts/domain"
)

func (s Store) StartPlan(ctx context.Context, ownerID, id int64, version int32, start domain.WorkoutStart) (workout domain.ActiveWorkout, created bool, err error) {
	err = pgx.BeginFunc(ctx, s.DB, func(tx pgx.Tx) error {
		active, found, err := lockRecording(ctx, tx, ownerID)
		if err != nil {
			return err
		}
		plan := domain.Plan{ID: id}
		var date time.Time
		var recordingID int64
		err = tx.QueryRow(ctx, `
			SELECT workout_date, name, notes, version, coalesce(active_workout_id, 0)
			FROM workouts.workouts WHERE owner_id=$1 AND id=$2 AND status IN ('planned','started_plan')
			FOR UPDATE`, ownerID, id).Scan(&date, &plan.Name, &plan.Notes, &plan.Version, &recordingID)
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.ErrNotFound
		}
		if err != nil {
			return err
		}
		plan.Date = date.Format(time.DateOnly)
		if err := plan.ValidateStart(version, start, active.ID, recordingID); err != nil {
			return err
		}
		if found {
			workout = active
			return s.loadExercises(ctx, tx, ownerID, &workout)
		}
		if err := s.loadGoals(ctx, tx, ownerID, &plan); err != nil {
			return err
		}
		blocks, err := plan.StartExercises()
		if err != nil {
			return err
		}
		_, offset := start.StartedAt.Zone()
		workout, created, err = readActive(tx.QueryRow(ctx, `
			INSERT INTO workouts.workouts (owner_id, workout_date, started_at, utc_offset_minutes, name, notes)
			VALUES ($1,$2,$3,$4,$5,$6) RETURNING `+fields,
			ownerID, start.Date, start.StartedAt, offset/60, plan.Name, plan.Notes))
		if err != nil {
			return err
		}
		workout.Exercises = blocks
		workout.SourcePlan = &domain.SourcePlan{
			Name: plan.Name, Date: plan.Date, Goals: make([]domain.Block, len(plan.Exercises)),
		}
		for i, saved := range plan.Exercises {
			workout.SourcePlan.Goals[i] = saved.Block
		}
		// These are saved blocks, including any subsequently archived exercises.
		if err := copyExercises(ctx, tx, workout.ID, id); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO workouts.workout_sets (workout_id, block_id, id, position)
			SELECT $1, block_id, id, position FROM workouts.plan_set_goals WHERE workout_id=$2`, workout.ID, id); err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `
			UPDATE workouts.workouts SET status='started_plan', active_workout_id=$2 WHERE id=$1`, id, workout.ID)
		if err != nil {
			return err
		}
		return loadPrevious(ctx, tx, ownerID, &workout)
	})
	return
}

func loadSourcePlan(ctx context.Context, tx pgx.Tx, ownerID int64, workout *domain.ActiveWorkout) error {
	var planID int64
	var date time.Time
	var plan domain.SourcePlan
	err := tx.QueryRow(ctx, `
		SELECT id, name, workout_date FROM workouts.workouts
		WHERE owner_id=$1 AND active_workout_id=$2 AND status='started_plan'`, ownerID, workout.ID).
		Scan(&planID, &plan.Name, &date)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	plan.Date = date.Format(time.DateOnly)
	plan.Goals, err = readGoals(ctx, tx, planID)
	workout.SourcePlan = &plan
	return err
}
