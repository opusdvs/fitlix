package postgres

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/opusdvs/fitlix/api/internal/exercises/domain"
)

type Catalog struct{ DB *pgxpool.Pool }

const visible = `
    SELECT id, name, type, muscle_group, false AS is_personal FROM exercises.exercises
    UNION ALL
    SELECT id, name, type, muscle_group, true AS is_personal FROM exercises.personal_exercises
    WHERE owner_id=$1`

func (c Catalog) List(ctx context.Context, ownerID int64) ([]domain.Exercise, error) {
	rows, err := c.DB.Query(ctx, visible+" ORDER BY name", ownerID)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByName[domain.Exercise])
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
		// in a new statement and retry if it was already renamed or deleted.
		err = c.DB.QueryRow(ctx, "SELECT * FROM ("+visible+") AS catalog WHERE "+nameMatches,
			ownerID, draft.Name).Scan(&item.ID, &item.Name, &item.Type, &item.MuscleGroup, &item.IsPersonal)
		if !errors.Is(err, pgx.ErrNoRows) {
			return item, false, err
		}
	}
}

func (c Catalog) Update(ctx context.Context, ownerID, id int64, draft domain.Draft) error {
	// The unique index handles personal names, including concurrent edits.
	result, err := c.DB.Exec(ctx, `
		UPDATE exercises.personal_exercises SET name=$2, type=$3, muscle_group=$4
		WHERE owner_id=$1 AND id=$5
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
	err = c.DB.QueryRow(ctx, "SELECT EXISTS (SELECT FROM exercises.personal_exercises WHERE owner_id=$1 AND id=$2)", ownerID, id).Scan(&owned)
	if err != nil {
		return err
	}
	if !owned {
		return domain.ErrExerciseNotFound
	}
	return domain.ErrExerciseExists
}

func (c Catalog) Delete(ctx context.Context, ownerID, id int64) error {
	result, err := c.DB.Exec(ctx, "DELETE FROM exercises.personal_exercises WHERE owner_id=$1 AND id=$2", ownerID, id)
	if err == nil && result.RowsAffected() == 0 {
		return domain.ErrExerciseNotFound
	}
	return err
}

func (c Catalog) DeleteForUser(ctx context.Context, tx pgx.Tx, userID int64) error {
	_, err := tx.Exec(ctx, "DELETE FROM exercises.personal_exercises WHERE owner_id=$1", userID)
	return err
}
