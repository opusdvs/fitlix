package postgres

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/opusdvs/fitlix/api/internal/exercises/domain"
)

type WorkoutStore interface {
	LockActive(ctx context.Context, tx pgx.Tx, ownerID int64) (int64, error)
	RemoveIncompatibleResults(ctx context.Context, tx pgx.Tx, ownerID, exerciseID int64, target domain.ExerciseType) error
}

type Catalog struct {
	DB       *pgxpool.Pool
	Workouts WorkoutStore
}

const accessible = `
    SELECT id, name, type, muscle_group, false AS is_personal, is_bodyweight, false AS is_archived
    FROM exercises.exercises
    UNION ALL
    SELECT id, name, type, muscle_group, true AS is_personal, false AS is_bodyweight, archived_at IS NOT NULL AS is_archived
    FROM exercises.personal_exercises
    WHERE owner_id=$1`

const visible = accessible + " AND archived_at IS NULL"

func scanExercise(row pgx.Row, item *domain.Exercise) error {
	return row.Scan(&item.ID, &item.Name, &item.Type, &item.MuscleGroup, &item.IsPersonal, &item.IsBodyweight, &item.IsArchived)
}

func (c Catalog) List(ctx context.Context, ownerID int64) ([]domain.Exercise, error) {
	rows, err := c.DB.Query(ctx, visible+" ORDER BY name", ownerID)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByName[domain.Exercise])
}

// WorkoutCatalog uses the transaction provided by the caller.
type WorkoutCatalog struct{}

// Lookup includes the owner’s archived exercises so saved blocks remain readable.
func (WorkoutCatalog) Lookup(ctx context.Context, tx pgx.Tx, ownerID int64, ids []int64) (map[int64]domain.Exercise, error) {
	rows, err := tx.Query(ctx, "SELECT * FROM ("+accessible+") AS catalog WHERE id=ANY($2::bigint[])", ownerID, ids)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := make(map[int64]domain.Exercise)
	for rows.Next() {
		var item domain.Exercise
		if err := scanExercise(rows, &item); err != nil {
			return nil, err
		}
		items[item.ID] = item
	}
	return items, rows.Err()
}

const nameMatches = `replace(lower(name), 'ё', 'е') = replace(lower($2::text COLLATE "ru-x-icu"), 'ё', 'е')`

func (c Catalog) Insert(ctx context.Context, ownerID int64, draft domain.Draft) (domain.Exercise, bool, error) {
	item := domain.Exercise{Name: draft.Name, Type: draft.Type, MuscleGroup: draft.MuscleGroup, IsPersonal: true}
	for {
		err := c.DB.QueryRow(ctx, `
        INSERT INTO exercises.personal_exercises (owner_id, name, type, muscle_group)
        SELECT $1, $2, $3, $4
        WHERE NOT EXISTS (SELECT FROM exercises.exercises WHERE `+nameMatches+`)
        ON CONFLICT DO NOTHING RETURNING id`,
			ownerID, draft.Name, draft.Type, draft.MuscleGroup).Scan(&item.ID)
		if !errors.Is(err, pgx.ErrNoRows) {
			return item, err == nil, err
		}
		// A competing insert can commit while ON CONFLICT waits. Read the winner
		// in a new statement and retry if it was already renamed or archived.
		row := c.DB.QueryRow(ctx, "SELECT * FROM ("+visible+") AS catalog WHERE "+nameMatches, ownerID, draft.Name)
		err = scanExercise(row, &item)
		if !errors.Is(err, pgx.ErrNoRows) {
			return item, false, err
		}
	}
}

func (c Catalog) Update(ctx context.Context, ownerID, id int64, draft domain.Draft) error {
	return pgx.BeginFunc(ctx, c.DB, func(tx pgx.Tx) error {
		if c.Workouts == nil {
			return errors.New("missing workout store")
		}
		if err := c.Workouts.RemoveIncompatibleResults(ctx, tx, ownerID, id, draft.Type); err != nil {
			return err
		}
		return updatePersonal(ctx, tx, ownerID, id, draft)
	})
}

func updatePersonal(ctx context.Context, tx pgx.Tx, ownerID, id int64, draft domain.Draft) error {
	// The unique index handles personal names, including concurrent edits.
	result, err := tx.Exec(ctx, `
		UPDATE exercises.personal_exercises SET name=$2, type=$3, muscle_group=$4
		WHERE owner_id=$1 AND id=$5 AND archived_at IS NULL
		  AND NOT EXISTS (SELECT FROM exercises.exercises WHERE `+nameMatches+`)`,
		ownerID, draft.Name, draft.Type, draft.MuscleGroup, id)
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "23505" && pgErr.ConstraintName == "personal_exercises_owner_name_unique" {
		return domain.ErrExerciseExists
	}
	if err != nil || result.RowsAffected() == 1 {
		return err
	}
	// Distinguish a shared name conflict from a missing or inaccessible target.
	var owned bool
	err = tx.QueryRow(ctx, "SELECT EXISTS (SELECT FROM exercises.personal_exercises WHERE owner_id=$1 AND id=$2 AND archived_at IS NULL)", ownerID, id).Scan(&owned)
	if err != nil {
		return err
	}
	if !owned {
		return domain.ErrExerciseNotFound
	}
	return domain.ErrExerciseExists
}

func (c Catalog) Archive(ctx context.Context, ownerID, id int64) error {
	return pgx.BeginFunc(ctx, c.DB, func(tx pgx.Tx) error {
		if c.Workouts == nil {
			return errors.New("missing workout store")
		}
		if _, err := c.Workouts.LockActive(ctx, tx, ownerID); err != nil {
			return err
		}
		result, err := tx.Exec(ctx, `
            UPDATE exercises.personal_exercises SET archived_at=COALESCE(archived_at, now())
            WHERE owner_id=$1 AND id=$2`, ownerID, id)
		if err == nil && result.RowsAffected() == 0 {
			return domain.ErrExerciseNotFound
		}
		return err
	})
}

func (c Catalog) DeleteForUser(ctx context.Context, tx pgx.Tx, userID int64) error {
	_, err := tx.Exec(ctx, "DELETE FROM exercises.personal_exercises WHERE owner_id=$1", userID)
	return err
}
