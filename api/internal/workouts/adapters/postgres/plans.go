package postgres

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/opusdvs/fitlix/api/internal/workouts/domain"
)

func (s Store) InsertPlan(ctx context.Context, ownerID, copyFrom int64, requestID string, details domain.Details, blocks []domain.Block) (plan domain.Plan, created bool, err error) {
	err = pgx.BeginFunc(ctx, s.DB, func(tx pgx.Tx) error {
		if err := lockOwner(ctx, tx, ownerID); err != nil {
			return err
		}
		err := tx.QueryRow(ctx, `
			INSERT INTO workouts.plans (owner_id, plan_request_id, workout_date, name, notes)
			VALUES ($1, $2, $3, $4, $5)
			ON CONFLICT (owner_id, plan_request_id) WHERE plan_request_id IS NOT NULL DO NOTHING
			RETURNING id`, ownerID, requestID, details.Date, details.Name, details.Notes).Scan(&plan.ID)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return err
		}
		if copyFrom != 0 {
			// Only blocks already present in the owner's source may retain archived exercises.
			var source domain.Plan
			err := s.loadCopySource(ctx, tx, ownerID, copyFrom, &source)
			if errors.Is(err, domain.ErrNotFound) {
				return domain.ErrInvalidExercises
			}
			if err != nil {
				return err
			}
			if err := source.ValidateExerciseTypes(); err != nil {
				return err
			}
			plan.Exercises = source.Exercises
		}
		plan.Details = details
		created = true
		return s.insertPlanBlocks(ctx, tx, ownerID, &plan, blocks)
	})
	if err != nil {
		return domain.Plan{}, false, err
	}
	return
}

func (s Store) UpdatePlan(ctx context.Context, ownerID int64, previous domain.Plan, details domain.Details, blocks []domain.Block) (domain.Plan, bool, error) {
	plan := previous
	updated := false
	err := pgx.BeginFunc(ctx, s.DB, func(tx pgx.Tx) error {
		if err := lockOwner(ctx, tx, ownerID); err != nil {
			return err
		}
		result, err := tx.Exec(ctx, `
			UPDATE workouts.workouts SET workout_date=$4, name=$5, notes=$6, version=version+1
			WHERE owner_id=$1 AND id=$2 AND status='planned' AND version=$3`,
			ownerID, plan.ID, details.Version, details.Date, details.Name, details.Notes)
		if err != nil || result.RowsAffected() == 0 {
			return err
		}
		updated = true
		plan.Details = details
		plan.Version++
		if previous.SameBlocks(blocks) {
			return nil
		}
		// Deleting blocks cascades to their goals. Replace the whole list atomically.
		if _, err := tx.Exec(ctx, "DELETE FROM workouts.workout_exercises WHERE workout_id=$1", plan.ID); err != nil {
			return err
		}
		return s.insertPlanBlocks(ctx, tx, ownerID, &plan, blocks)
	})
	return plan, updated, err
}

func (s Store) DeletePlan(ctx context.Context, ownerID, id int64, version int32) (bool, error) {
	result, err := s.DB.Exec(ctx, `
		DELETE FROM workouts.workouts WHERE owner_id=$1 AND id=$2 AND status='planned' AND version=$3`,
		ownerID, id, version)
	return result.RowsAffected() == 1, err
}

func (s Store) insertPlanBlocks(ctx context.Context, tx pgx.Tx, ownerID int64, plan *domain.Plan, blocks []domain.Block) error {
	if len(blocks) == 0 {
		plan.Exercises = nil
		return nil
	}
	ids := make([]int64, len(blocks))
	keys := make([]string, len(blocks))
	for i, block := range blocks {
		ids[i], keys[i] = block.ExerciseID, block.ID
	}
	items, err := s.Catalog.Lookup(ctx, tx, ownerID, ids)
	if err != nil {
		return err
	}
	existing := make(map[string]domain.PlanExercise, len(plan.Exercises))
	for _, saved := range plan.Exercises {
		existing[saved.ID] = saved
	}
	plan.Exercises = make([]domain.PlanExercise, len(blocks))
	for i, block := range blocks {
		plan.Exercises[i], err = block.ForPlanEdit(items[block.ExerciseID], existing[block.ID])
		if err != nil {
			return err
		}
	}
	if _, err := tx.Exec(ctx, `
			INSERT INTO workouts.workout_exercises (workout_id, id, exercise_id, position)
			SELECT $1, key::uuid, exercise_id, position
			FROM unnest($2::text[], $3::bigint[]) WITH ORDINALITY AS input(key, exercise_id, position)`,
		plan.ID, keys, ids); err != nil {
		return err
	}
	return insertGoals(ctx, tx, plan.ID, blocks)
}

func insertGoals(ctx context.Context, tx pgx.Tx, workoutID int64, blocks []domain.Block) error {
	var parents, setIDs, cardioIDs []string
	var positions []int32
	var weights, reps, minutes, meters []*int32
	for _, block := range blocks {
		for i, set := range block.Sets {
			parents = append(parents, block.ID)
			setIDs = append(setIDs, set.ID)
			positions = append(positions, int32(i+1))
			weights = append(weights, set.WeightGrams)
			reps = append(reps, set.Reps)
		}
		if c := block.Cardio; c != nil {
			cardioIDs = append(cardioIDs, block.ID)
			minutes = append(minutes, c.DurationMinutes)
			meters = append(meters, c.DistanceMeters)
		}
	}
	if len(setIDs) != 0 {
		_, err := tx.Exec(ctx, `
			INSERT INTO workouts.plan_set_goals (workout_id, block_id, id, position, weight_grams, reps)
			SELECT $1, parent::uuid, key::uuid, pos, weight, reps
			FROM unnest($2::text[], $3::text[], $4::integer[], $5::integer[], $6::integer[])
				AS input(parent, key, pos, weight, reps)`, workoutID, parents, setIDs, positions, weights, reps)
		if err != nil {
			return err
		}
	}
	if len(cardioIDs) != 0 {
		_, err := tx.Exec(ctx, `
			INSERT INTO workouts.plan_cardio_goals (workout_id, block_id, duration_minutes, distance_meters)
			SELECT $1, key::uuid, minutes, meters
			FROM unnest($2::text[], $3::integer[], $4::integer[]) AS input(key, minutes, meters)`,
			workoutID, cardioIDs, minutes, meters)
		return err
	}
	return nil
}

func (s Store) PlanByRequest(ctx context.Context, ownerID int64, requestID string) (domain.Plan, bool, error) {
	return s.readPlan(ctx, ownerID, "plan_request_id=$2", requestID)
}

func (s Store) Plan(ctx context.Context, ownerID, id int64) (domain.Plan, error) {
	plan, found, err := s.readPlan(ctx, ownerID, "id=$2", id)
	if err == nil && !found {
		return domain.Plan{}, domain.ErrNotFound
	}
	return plan, err
}

func (s Store) PlanCopy(ctx context.Context, ownerID, id int64) (source domain.Plan, err error) {
	err = pgx.BeginTxFunc(ctx, s.DB, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly}, func(tx pgx.Tx) error {
		return s.loadCopySource(ctx, tx, ownerID, id, &source)
	})
	return
}

func (s Store) loadCopySource(ctx context.Context, tx pgx.Tx, ownerID, id int64, source *domain.Plan) error {
	var status string
	err := tx.QueryRow(ctx, `
			SELECT id, status, name, version FROM workouts.workouts
			WHERE owner_id=$1 AND id=$2 AND status IN ('planned','completed')`,
		ownerID, id).Scan(&source.ID, &status, &source.Name, &source.Version)
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.ErrNotFound
	}
	if err != nil {
		return err
	}
	if status == "planned" {
		return s.loadGoals(ctx, tx, ownerID, source)
	}
	// The summary omits unfinished exercises and sets.
	blocks, err := s.loadBlocks(ctx, tx, ownerID, id)
	if err != nil {
		return err
	}
	source.Exercises = domain.PlanStructure(blocks)
	return nil
}

func (s Store) readPlan(ctx context.Context, ownerID int64, predicate string, key any) (plan domain.Plan, found bool, err error) {
	err = pgx.BeginTxFunc(ctx, s.DB, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly}, func(tx pgx.Tx) error {
		var date time.Time
		err := tx.QueryRow(ctx, `
			SELECT id, workout_date, name, notes, version
			FROM workouts.workouts WHERE status='planned' AND owner_id=$1 AND `+predicate,
			ownerID, key).Scan(&plan.ID, &date, &plan.Name, &plan.Notes, &plan.Version)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return err
		}
		found = true
		plan.Date = date.Format(time.DateOnly)
		return s.loadGoals(ctx, tx, ownerID, &plan)
	})
	return
}

func readGoals(ctx context.Context, tx pgx.Tx, planID int64) ([]domain.Block, error) {
	rows, err := tx.Query(ctx, `
		SELECT b.id::text, b.exercise_id, s.id::text, s.weight_grams, s.reps,
		       c.block_id IS NOT NULL, c.duration_minutes, c.distance_meters
		FROM workouts.workout_exercises b
		LEFT JOIN workouts.plan_set_goals s ON s.workout_id=b.workout_id AND s.block_id=b.id
		LEFT JOIN workouts.plan_cardio_goals c ON c.workout_id=b.workout_id AND c.block_id=b.id
		WHERE b.workout_id=$1 ORDER BY b.position, s.position`, planID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	blocks := []domain.Block{}
	for rows.Next() {
		var block domain.Block
		var setID *string
		var set domain.Set
		var hasCardio bool
		var cardio domain.CardioResult
		if err := rows.Scan(&block.ID, &block.ExerciseID, &setID, &set.WeightGrams, &set.Reps,
			&hasCardio, &cardio.DurationMinutes, &cardio.DistanceMeters); err != nil {
			return nil, err
		}
		if len(blocks) == 0 || blocks[len(blocks)-1].ID != block.ID {
			if hasCardio {
				block.Cardio = &cardio
			}
			blocks = append(blocks, block)
		}
		if setID != nil {
			set.ID = *setID
			last := &blocks[len(blocks)-1]
			last.Sets = append(last.Sets, set)
		}
	}
	return blocks, rows.Err()
}

func (s Store) loadGoals(ctx context.Context, tx pgx.Tx, ownerID int64, plan *domain.Plan) error {
	blocks, err := readGoals(ctx, tx, plan.ID)
	if err != nil || len(blocks) == 0 {
		return err
	}
	// The catalog supplies current labels. The saved goals determine the block type.
	ids := make([]int64, len(blocks))
	for i, block := range blocks {
		ids[i] = block.ExerciseID
	}
	items, err := s.Catalog.Lookup(ctx, tx, ownerID, ids)
	if err != nil {
		return err
	}
	plan.Exercises = make([]domain.PlanExercise, len(blocks))
	for i, id := range ids {
		item, ok := items[id]
		if !ok {
			return errors.New("missing exercise in workout plan")
		}
		plan.Exercises[i] = domain.PlanExercise{Block: blocks[i], Exercise: item}
	}
	return nil
}
