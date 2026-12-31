package postgres

import (
	"context"
	"errors"
	"slices"

	"github.com/jackc/pgx/v5"
	"github.com/opusdvs/fitlix/api/internal/workouts/domain"
)

func (s Store) UpdateExercises(ctx context.Context, ownerID, id int64, version int32, blocks []domain.Block) (workout domain.ActiveWorkout, updated bool, err error) {
	err = pgx.BeginFunc(ctx, s.DB, func(tx pgx.Tx) error {
		var err error
		workout, updated, err = readActive(tx.QueryRow(ctx, `
            UPDATE workouts.workouts SET version=version+1
            WHERE owner_id=$1 AND id=$2 AND status='active' AND version=$3
            RETURNING `+fields, ownerID, id, version))
		if err != nil || !updated {
			return err
		}
		return s.replaceExercises(ctx, tx, ownerID, &workout, blocks)
	})
	return
}

func (s Store) loadExercises(ctx context.Context, tx pgx.Tx, ownerID int64, workout *domain.ActiveWorkout) error {
	exercises, err := s.loadBlocks(ctx, tx, ownerID, workout.ID)
	if err != nil {
		return err
	}
	workout.Exercises = exercises
	return loadReferences(ctx, tx, ownerID, workout)
}

func (s Store) loadBlocks(ctx context.Context, tx pgx.Tx, ownerID, workoutID int64) ([]domain.WorkoutExercise, error) {
	rows, err := tx.Query(ctx, `
        SELECT b.id::text, b.exercise_id, s.id::text, s.weight_grams, s.reps, s.completed,
               c.duration_minutes, c.distance_meters, c.completed
        FROM workouts.workout_exercises b
        LEFT JOIN workouts.workout_sets s ON s.workout_id=b.workout_id AND s.block_id=b.id
        LEFT JOIN workouts.workout_cardio_results c ON c.workout_id=b.workout_id AND c.block_id=b.id
        WHERE b.workout_id=$1 ORDER BY b.position, s.position`, workoutID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var blocks []domain.Block
	for rows.Next() {
		var block domain.Block
		var setID *string
		var set domain.Set
		var cardio domain.CardioResult
		var completed *bool
		if err := rows.Scan(&block.ID, &block.ExerciseID, &setID, &set.WeightGrams, &set.Reps, &set.Completed,
			&cardio.DurationMinutes, &cardio.DistanceMeters, &completed); err != nil {
			return nil, err
		}
		if completed != nil {
			cardio.Completed = *completed
			block.Cardio = &cardio
		}
		if len(blocks) == 0 || blocks[len(blocks)-1].ID != block.ID {
			blocks = append(blocks, block)
		}
		if setID != nil {
			set.ID = *setID
			last := &blocks[len(blocks)-1]
			last.Sets = append(last.Sets, set)
		}
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	exercises, _, err := s.resolve(ctx, tx, ownerID, blocks)
	return exercises, err
}

func (s Store) resolve(ctx context.Context, tx pgx.Tx, ownerID int64, blocks []domain.Block) ([]domain.WorkoutExercise, []int64, error) {
	ids := make([]int64, len(blocks))
	if len(blocks) == 0 {
		return nil, ids, nil
	}
	for i, block := range blocks {
		ids[i] = block.ExerciseID
	}
	items, err := s.Catalog(tx).Lookup(ctx, ownerID, ids)
	if err != nil {
		return nil, nil, err
	}
	exercises := make([]domain.WorkoutExercise, len(blocks))
	for i, block := range blocks {
		exercises[i], err = block.Resolve(items[block.ExerciseID])
		if err != nil {
			return nil, nil, err
		}
	}
	return exercises, ids, nil
}

func (s Store) replaceExercises(ctx context.Context, tx pgx.Tx, ownerID int64, workout *domain.ActiveWorkout, blocks []domain.Block) error {
	exercises, ids, err := s.resolve(ctx, tx, ownerID, blocks)
	if err != nil {
		return err
	}
	workout.Exercises = exercises
	keys := make([]string, len(blocks))
	archived := make([]bool, len(blocks))
	for i, block := range blocks {
		keys[i] = block.ID
		archived[i] = workout.Exercises[i].Exercise.IsArchived
	}
	if _, err := tx.Exec(ctx, `DELETE FROM workouts.workout_exercises
        WHERE workout_id=$1 AND id <> ALL($2::text[]::uuid[])`, workout.ID, keys); err != nil {
		return err
	}
	// Only existing block/exercise pairs may keep an archived exercise.
	// A filtered insert or a reassignment below rolls back the entire list.
	result, err := tx.Exec(ctx, `
        INSERT INTO workouts.workout_exercises AS block (workout_id,id,exercise_id,position)
        SELECT $1,key::uuid,exercise_id,position
        FROM unnest($2::text[], $3::bigint[], $4::boolean[]) WITH ORDINALITY AS input(key,exercise_id,archived,position)
        WHERE NOT input.archived OR EXISTS (
            SELECT FROM workouts.workout_exercises saved
            WHERE saved.workout_id=$1 AND saved.id=input.key::uuid AND saved.exercise_id=input.exercise_id
        )
        ON CONFLICT (workout_id,id) DO UPDATE SET position=excluded.position
        WHERE block.exercise_id=excluded.exercise_id`, workout.ID, keys, ids, archived)
	if err != nil {
		return err
	}
	if result.RowsAffected() != int64(len(blocks)) {
		return domain.ErrInvalidExercises
	}
	if err := replaceSets(ctx, tx, workout.ID, blocks); err != nil {
		return err
	}
	if err := replaceCardio(ctx, tx, workout.ID, blocks); err != nil {
		return err
	}
	for i, block := range blocks {
		cardio := workout.Exercises[i].Exercise.Type == domain.Cardio
		if (cardio && block.Cardio == nil) || (!cardio && block.Sets == nil) ||
			slices.ContainsFunc(block.Sets, func(set domain.Set) bool { return set.Completed == nil }) {
			// Return preserved results omitted by older clients.
			return s.loadExercises(ctx, tx, ownerID, workout)
		}
	}
	return loadReferences(ctx, tx, ownerID, workout)
}

func loadReferences(ctx context.Context, tx pgx.Tx, ownerID int64, workout *domain.ActiveWorkout) error {
	if workout.SourceWorkout == nil {
		if err := loadSourcePlan(ctx, tx, ownerID, workout); err != nil {
			return err
		}
	}
	return loadPrevious(ctx, tx, ownerID, workout)
}

// LockActive serializes catalog changes with workout starts and list edits.
func (s CatalogTx) LockActive(ctx context.Context, ownerID int64) error {
	_, err := s.lockActive(ctx, ownerID)
	return err
}

func (s CatalogTx) lockActive(ctx context.Context, ownerID int64) (int64, error) {
	tx := s.Tx
	if err := lockOwner(ctx, tx, ownerID); err != nil {
		return 0, err
	}
	var id int64
	err := tx.QueryRow(ctx, `SELECT id FROM workouts.workouts WHERE owner_id=$1 AND status='active' FOR UPDATE`, ownerID).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, nil
	}
	return id, err
}

func (s CatalogTx) RemoveIncompatibleResults(ctx context.Context, ownerID, exerciseID int64, target domain.ExerciseType) error {
	tx := s.Tx
	id, err := s.lockActive(ctx, ownerID)
	if err != nil || id == 0 {
		return err
	}
	query := `
        DELETE FROM workouts.workout_sets s USING workouts.workout_exercises b
        WHERE b.workout_id=$1 AND b.exercise_id=$2 AND s.workout_id=b.workout_id AND s.block_id=b.id`
	if target == domain.Strength {
		query = `
        DELETE FROM workouts.workout_cardio_results c USING workouts.workout_exercises b
        WHERE b.workout_id=$1 AND b.exercise_id=$2 AND c.workout_id=b.workout_id AND c.block_id=b.id`
	}
	result, err := tx.Exec(ctx, query, id, exerciseID)
	if err != nil || result.RowsAffected() == 0 {
		return err
	}
	_, err = tx.Exec(ctx, `UPDATE workouts.workouts SET version=version+1 WHERE id=$1`, id)
	return err
}
