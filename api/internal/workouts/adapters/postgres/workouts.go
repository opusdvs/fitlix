package postgres

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/opusdvs/fitlix/api/internal/workouts/domain"
)

type Store struct{ DB *pgxpool.Pool }

func (s Store) DeleteForUser(ctx context.Context, tx pgx.Tx, userID int64) error {
	_, err := tx.Exec(ctx, "DELETE FROM workouts.workouts WHERE owner_id=$1", userID)
	return err
}

const fields = "id, workout_date, started_at, utc_offset_minutes"

func readActive(row pgx.Row) (domain.ActiveWorkout, bool, error) {
	var workout domain.ActiveWorkout
	var date time.Time
	var offset int
	err := row.Scan(&workout.ID, &date, &workout.StartedAt, &offset)
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.ActiveWorkout{}, false, nil
	}
	if err != nil {
		return domain.ActiveWorkout{}, false, err
	}
	workout.Date = date.Format(time.DateOnly)
	// PostgreSQL stores the instant, not the original UTC offset.
	workout.StartedAt = workout.StartedAt.In(time.FixedZone("", offset*60))
	return workout, true, nil
}

func (s Store) Active(ctx context.Context, ownerID int64) (domain.ActiveWorkout, bool, error) {
	return readActive(s.DB.QueryRow(ctx, "SELECT "+fields+
		" FROM workouts.workouts WHERE owner_id=$1 AND status='active'", ownerID))
}

func (s Store) Start(ctx context.Context, ownerID int64, start time.Time) (domain.ActiveWorkout, bool, error) {
	_, offset := start.Zone()
	for {
		workout, created, err := readActive(s.DB.QueryRow(ctx, `
			INSERT INTO workouts.workouts (owner_id, workout_date, started_at, utc_offset_minutes)
			VALUES ($1, $2, $3, $4)
			ON CONFLICT (owner_id) WHERE status='active' DO NOTHING
			RETURNING `+fields, ownerID, start.Format(time.DateOnly), start, offset/60))
		if created || err != nil {
			return workout, created, err
		}
		// Read the winning insert with a new snapshot. Retry if it has already ended.
		workout, found, err := s.Active(ctx, ownerID)
		if found || err != nil {
			return workout, false, err
		}
	}
}
