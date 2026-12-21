package postgres

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/opusdvs/fitlix/api/internal/workouts/domain"
)

func (s Store) Repeat(ctx context.Context, ownerID, id int64, version int32, start domain.WorkoutStart) (workout domain.ActiveWorkout, created bool, err error) {
	err = pgx.BeginFunc(ctx, s.DB, func(tx pgx.Tx) error {
		active, found, err := lockRecording(ctx, tx, ownerID)
		if err != nil {
			return err
		}
		// A retry can arrive after the original was edited or deleted.
		if active.SourceWorkout.Matches(id, version) {
			workout = active
			return s.loadExercises(ctx, tx, ownerID, &workout)
		}
		var date time.Time
		var name string
		source := domain.SourceWorkout{ID: id}
		err = tx.QueryRow(ctx, `
			SELECT workout_date, name, version FROM workouts.workouts
			WHERE owner_id=$1 AND id=$2 AND status='completed' FOR SHARE`, ownerID, id).Scan(&date, &name, &source.Version)
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.ErrNotFound
		}
		if err != nil {
			return err
		}
		source.Date = date.Format(time.DateOnly)
		if err := source.ValidateRepeat(version, found); err != nil {
			return err
		}

		// Resolve the full structure before clearing results to detect incompatible catalog changes.
		blocks, err := s.loadBlocks(ctx, tx, ownerID, id)
		if err != nil {
			return err
		}
		_, offset := start.StartedAt.Zone()
		workout, created, err = readActive(tx.QueryRow(ctx, `
			INSERT INTO workouts.workouts (owner_id, workout_date, started_at, utc_offset_minutes, name,
			                               source_workout_id, source_workout_version, source_workout_date)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING `+fields,
			ownerID, start.Date, start.StartedAt, offset/60, name, source.ID, source.Version, source.Date))
		if err != nil {
			return err
		}
		if err := copyExercises(ctx, tx, workout.ID, id); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO workouts.workout_sets (workout_id, block_id, id, position)
			SELECT $1, block_id, id, position FROM workouts.workout_sets WHERE workout_id=$2`, workout.ID, id); err != nil {
			return err
		}
		workout.Exercises = domain.RepeatExercises(blocks)
		return loadPrevious(ctx, tx, ownerID, &workout)
	})
	return
}
