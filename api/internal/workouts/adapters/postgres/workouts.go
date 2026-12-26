package postgres

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	catalog "github.com/opusdvs/fitlix/api/internal/exercises/domain"
	"github.com/opusdvs/fitlix/api/internal/workouts/domain"
)

type Catalog interface {
	Lookup(ctx context.Context, tx pgx.Tx, ownerID int64, ids []int64) (map[int64]catalog.Exercise, error)
}

type Store struct {
	DB      *pgxpool.Pool
	Catalog Catalog
}

func (s Store) DeleteForUser(ctx context.Context, tx pgx.Tx, userID int64) error {
	_, err := tx.Exec(ctx, "DELETE FROM workouts.workouts WHERE owner_id=$1", userID)
	return err
}

const fields = "id, workout_date, started_at, utc_offset_minutes, name, notes, version, source_workout_id, source_workout_version, source_workout_date"

// PostgreSQL stores the instant, not the original UTC offset.
func localStartTime(start time.Time, offsetMinutes int) time.Time {
	return start.In(time.FixedZone("", offsetMinutes*60))
}

func readActive(row pgx.Row) (domain.ActiveWorkout, bool, error) {
	var workout domain.ActiveWorkout
	var date time.Time
	var offset int
	var sourceID *int64
	var sourceVersion *int32
	var sourceDate *time.Time
	err := row.Scan(&workout.ID, &date, &workout.StartedAt, &offset,
		&workout.Name, &workout.Notes, &workout.Version, &sourceID, &sourceVersion, &sourceDate)
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.ActiveWorkout{}, false, nil
	}
	if err != nil {
		return domain.ActiveWorkout{}, false, err
	}
	workout.Date = date.Format(time.DateOnly)
	if sourceID != nil {
		workout.SourceWorkout = &domain.SourceWorkout{ID: *sourceID, Version: *sourceVersion, Date: sourceDate.Format(time.DateOnly)}
	}
	workout.StartedAt = localStartTime(workout.StartedAt, offset)
	return workout, true, nil
}

// Keep the workout version and the ordered blocks in the same snapshot.
func (s Store) Active(ctx context.Context, ownerID int64) (workout domain.ActiveWorkout, found bool, err error) {
	err = pgx.BeginTxFunc(ctx, s.DB, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly}, func(tx pgx.Tx) error {
		var err error
		workout, found, err = readActive(tx.QueryRow(ctx, "SELECT "+fields+
			" FROM workouts.workouts WHERE owner_id=$1 AND status='active'", ownerID))
		if err != nil || !found {
			return err
		}
		return s.loadExercises(ctx, tx, ownerID, &workout)
	})
	return
}

func (s Store) UpdateDetails(ctx context.Context, ownerID, id int64, details domain.Details) (workout domain.ActiveWorkout, updated bool, err error) {
	err = pgx.BeginFunc(ctx, s.DB, func(tx pgx.Tx) error {
		var err error
		workout, updated, err = readActive(tx.QueryRow(ctx, `
            UPDATE workouts.workouts
            SET name=$3, workout_date=$4, notes=$5, version=version+1
            WHERE owner_id=$1 AND id=$2 AND status='active' AND version=$6
            RETURNING `+fields, ownerID, id, details.Name, details.Date, details.Notes, details.Version))
		if err != nil || !updated {
			return err
		}
		return s.loadExercises(ctx, tx, ownerID, &workout)
	})
	return
}

// Serialize workout and plan creation with catalog changes before a workout row exists.
func lockOwner(ctx context.Context, tx pgx.Tx, ownerID int64) error {
	_, err := tx.Exec(ctx, "SELECT pg_advisory_xact_lock($1::bigint)", ownerID)
	return err
}

func (s Store) Start(ctx context.Context, ownerID int64, start domain.WorkoutStart, blocks []domain.Block) (workout domain.ActiveWorkout, created bool, err error) {
	_, offset := start.StartedAt.Zone()
	err = pgx.BeginFunc(ctx, s.DB, func(tx pgx.Tx) error {
		if err := lockOwner(ctx, tx, ownerID); err != nil {
			return err
		}
		for {
			var err error
			workout, created, err = readActive(tx.QueryRow(ctx, `
                INSERT INTO workouts.workouts (owner_id, workout_date, started_at, utc_offset_minutes)
                VALUES ($1, $2, $3, $4)
                ON CONFLICT (owner_id) WHERE status='active' DO NOTHING
                RETURNING `+fields, ownerID, start.Date, start.StartedAt, offset/60))
			if err != nil {
				return err
			}
			if created {
				return s.replaceExercises(ctx, tx, ownerID, &workout, blocks)
			}
			// Lock the winning row until its blocks have been read.
			var found bool
			workout, found, err = readActive(tx.QueryRow(ctx, "SELECT "+fields+
				" FROM workouts.workouts WHERE owner_id=$1 AND status='active' FOR SHARE", ownerID))
			if err != nil {
				return err
			}
			if found {
				return s.loadExercises(ctx, tx, ownerID, &workout)
			}
		}
	})
	return
}

// All writes to the blocks lock their parent workout first.
func lockActive(ctx context.Context, tx pgx.Tx, ownerID, id int64) (domain.ActiveWorkout, bool, error) {
	return readActive(tx.QueryRow(ctx, "SELECT "+fields+
		" FROM workouts.workouts WHERE owner_id=$1 AND id=$2 AND status='active' FOR UPDATE", ownerID, id))
}

func (s Store) Cancel(ctx context.Context, ownerID, id int64, version int32) (conflict domain.ActiveWorkout, err error) {
	err = pgx.BeginFunc(ctx, s.DB, func(tx pgx.Tx) error {
		workout, found, err := lockActive(ctx, tx, ownerID, id)
		if err != nil {
			return err
		}
		if !found {
			return domain.ErrNotFound
		}
		if workout.Version != version {
			if err := s.loadExercises(ctx, tx, ownerID, &workout); err != nil {
				return err
			}
			conflict = workout
			return domain.ErrConflict
		}
		_, err = tx.Exec(ctx, "DELETE FROM workouts.workouts WHERE id=$1", id)
		return err
	})
	return
}

func (s Store) Complete(ctx context.Context, ownerID, id int64, version int32, finishedAt time.Time) (result domain.Completion, conflict *domain.ActiveWorkout, err error) {
	err = pgx.BeginFunc(ctx, s.DB, func(tx pgx.Tx) error {
		workout, found, err := lockActive(ctx, tx, ownerID, id)
		if err != nil {
			return err
		}
		if !found {
			// A retry after a lost response may arrive after the next workout started.
			var date time.Time
			err := tx.QueryRow(ctx, `
				SELECT id, coalesce(completion_date, workout_date), coalesce(completion_version, version)
				FROM workouts.workouts
				WHERE owner_id=$1 AND id=$2 AND status='completed' AND coalesce(completion_version, version)-1=$3`,
				ownerID, id, version).Scan(&result.ID, &date, &result.Version)
			if errors.Is(err, pgx.ErrNoRows) {
				return domain.ErrNotFound
			}
			result.Date = date.Format(time.DateOnly)
			return err
		}
		if err := s.loadExercises(ctx, tx, ownerID, &workout); err != nil {
			return err
		}
		result, conflict, err = workout.Complete(version)
		if err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `
			UPDATE workouts.workouts SET status='completed', version=$2, duration_seconds=$3
			WHERE id=$1`, id, result.Version, workout.DurationSeconds(finishedAt))
		return err
	})
	return
}

// Both plan starts and repeats lock the recording before its source.
func lockRecording(ctx context.Context, tx pgx.Tx, ownerID int64) (domain.ActiveWorkout, bool, error) {
	if err := lockOwner(ctx, tx, ownerID); err != nil {
		return domain.ActiveWorkout{}, false, err
	}
	return readActive(tx.QueryRow(ctx, "SELECT "+fields+
		" FROM workouts.workouts WHERE owner_id=$1 AND status='active' FOR UPDATE", ownerID))
}

func copyExercises(ctx context.Context, tx pgx.Tx, workoutID, sourceID int64) error {
	_, err := tx.Exec(ctx, `
		INSERT INTO workouts.workout_exercises (workout_id, id, exercise_id, position)
		SELECT $1, id, exercise_id, position FROM workouts.workout_exercises WHERE workout_id=$2`, workoutID, sourceID)
	return err
}
