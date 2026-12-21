package postgres

import (
	"context"

	"github.com/jackc/pgx/v5"
	"github.com/opusdvs/fitlix/api/internal/workouts/domain"
)

// Only explicit lists replace stored sets. A block omitted from the workout
// itself was already removed with its sets by the cascading foreign key.
func replaceSets(ctx context.Context, tx pgx.Tx, workoutID int64, blocks []domain.Block) error {
	var replaced, parents, ids []string
	var positions []int32
	var weights, reps []*int32
	var completed []*bool
	for _, block := range blocks {
		if block.Sets == nil {
			continue
		}
		replaced = append(replaced, block.ID)
		for index, set := range block.Sets {
			parents = append(parents, block.ID)
			ids = append(ids, set.ID)
			positions = append(positions, int32(index+1))
			weights = append(weights, set.WeightGrams)
			reps = append(reps, set.Reps)
			completed = append(completed, set.Completed)
		}
	}
	if len(replaced) == 0 {
		return nil
	}
	_, err := tx.Exec(ctx, `
        DELETE FROM workouts.workout_sets s
        WHERE workout_id=$1 AND block_id=ANY($2::text[]::uuid[])
          AND NOT EXISTS (
              SELECT FROM unnest($3::text[], $4::text[]) AS keep(parent, key)
              WHERE s.block_id=parent::uuid AND s.id=key::uuid
          )`, workoutID, replaced, parents, ids)
	if err != nil || len(ids) == 0 {
		return err
	}
	_, err = tx.Exec(ctx, `
        INSERT INTO workouts.workout_sets AS s (workout_id, block_id, id, position, weight_grams, reps, completed)
        SELECT $1, parent::uuid, key::uuid, pos, weight, reps,
               COALESCE(input.completed, input.reps IS NOT NULL AND EXISTS (
                   SELECT FROM workouts.workout_sets old
                   WHERE old.workout_id=$1 AND old.block_id=parent::uuid AND old.id=key::uuid AND old.completed
               ))
        FROM unnest($2::text[], $3::text[], $4::integer[], $5::integer[], $6::integer[], $7::boolean[])
             AS input(parent, key, pos, weight, reps, completed)
        ON CONFLICT (workout_id, block_id, id) DO UPDATE
        SET position=excluded.position, weight_grams=excluded.weight_grams, reps=excluded.reps, completed=excluded.completed
        WHERE (s.position, s.weight_grams, s.reps, s.completed)
            IS DISTINCT FROM (excluded.position, excluded.weight_grams, excluded.reps, excluded.completed)`,
		workoutID, parents, ids, positions, weights, reps, completed)
	return err
}
