package postgres

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/opusdvs/fitlix/api/internal/workouts/domain"
)

func (s Store) DeleteSummary(ctx context.Context, ownerID, id int64, version int32) (bool, error) {
	result, err := s.DB.Exec(ctx, `
		DELETE FROM workouts.workouts WHERE owner_id=$1 AND id=$2 AND status='completed' AND version=$3`,
		ownerID, id, version)
	return result.RowsAffected() == 1, err
}

func (s Store) Summary(ctx context.Context, ownerID, id int64) (result domain.Summary, err error) {
	err = pgx.BeginTxFunc(ctx, s.DB, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly}, func(tx pgx.Tx) error {
		if err := s.readSummary(ctx, tx, ownerID, id, false, &result); err != nil {
			return err
		}
		return s.loadSummaryStats(ctx, tx, ownerID, &result)
	})
	return
}

func (s Store) loadSummaryStats(ctx context.Context, tx pgx.Tx, ownerID int64, current *domain.Summary) error {
	if err := loadPersonalRecords(ctx, tx, ownerID, current); err != nil {
		return err
	}
	// Compare whole sessions, even when individual exercises refer to different dates.
	var previous domain.Summary
	var date time.Time
	err := tx.QueryRow(ctx, `
		SELECT id, workout_date FROM workouts.workouts
		WHERE owner_id=$1 AND status='completed' AND (workout_date, id) < ($2, $3)
		ORDER BY workout_date DESC, id DESC LIMIT 1`, ownerID, current.Date, current.ID).Scan(&previous.ID, &date)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	if err := s.loadResults(ctx, tx, ownerID, &previous, nil); err != nil {
		return err
	}
	current.PreviousVolume = &domain.PreviousVolume{Date: date.Format(time.DateOnly), WorkoutVolume: previous.Volume()}
	return nil
}

func (s Store) readSummary(ctx context.Context, tx pgx.Tx, ownerID, id int64, lock bool, result *domain.Summary) error {
	query := `
		SELECT id, name, notes, version, workout_date, source_workout_date,
		       started_at, utc_offset_minutes, duration_seconds,
		       (SELECT count(*) FROM workouts.workout_sets WHERE workout_id=$2 AND NOT completed),
		       NOT EXISTS (
			SELECT FROM workouts.workouts WHERE owner_id=$1 AND status='completed' AND id<$2
		)
		FROM workouts.workouts WHERE owner_id=$1 AND status='completed' AND id=$2`
	if lock {
		query += " FOR UPDATE"
	}
	var date, startedAt time.Time
	var offset int
	var duration *int64
	var sourceDate *time.Time
	err := tx.QueryRow(ctx, query, ownerID, id).Scan(&result.ID, &result.Name, &result.Notes, &result.Version,
		&date, &sourceDate, &startedAt, &offset, &duration, &result.SkippedSets, &result.IsFirstWorkout)
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.ErrNotFound
	}
	if err != nil {
		return err
	}
	result.Date = date.Format(time.DateOnly)
	if duration != nil {
		result.Timing = &domain.WorkoutTiming{StartedAt: localStartTime(startedAt, offset), DurationSeconds: *duration}
	}
	var copied map[string]*domain.Performance
	if !lock {
		// Editing reads only the stored results. Comparisons are for viewing.
		copied = make(map[string]*domain.Performance)
		if sourceDate != nil {
			if err := loadRepeatResults(ctx, tx, id, sourceDate.Format(time.DateOnly), copied); err != nil {
				return err
			}
		}
	}
	return s.loadResults(ctx, tx, ownerID, result, copied)
}

type summaryKey struct {
	domain.Occurrence
	blockID string
}

func (m metrics) addCompletedTo(block *domain.ExerciseResult) {
	if m.minutes != nil {
		block.Cardio = &domain.CardioResult{DurationMinutes: m.minutes, DistanceMeters: m.meters, Completed: true}
	} else {
		block.Sets = append(block.Sets, domain.SetResult{Number: *m.position, WeightGrams: m.weight, Reps: *m.reps})
	}
}

// A personal exercise may have changed type since completion. Read the
// original metrics from the workout and only use the catalog for labels.
func (s Store) loadResults(ctx context.Context, tx pgx.Tx, ownerID int64, result *domain.Summary, copied map[string]*domain.Performance) error {
	rows, err := tx.Query(ctx, `
		WITH numbered AS (
			SELECT *, row_number() OVER (PARTITION BY exercise_id ORDER BY position) AS occurrence
			FROM workouts.workout_exercises WHERE workout_id=$1
		)
		SELECT b.position, b.exercise_id, b.occurrence, b.id::text, s.position, s.weight_grams, s.reps, c.duration_minutes, c.distance_meters
		FROM numbered b
		LEFT JOIN workouts.workout_sets s ON s.workout_id=b.workout_id AND s.block_id=b.id AND s.completed
		LEFT JOIN workouts.workout_cardio_results c ON c.workout_id=b.workout_id AND c.block_id=b.id AND c.completed
		WHERE s.completed OR c.completed
		ORDER BY b.position, s.position`, result.ID)
	if err != nil {
		return err
	}
	defer rows.Close()
	var ids []int64
	var keys []summaryKey
	for rows.Next() {
		var position int
		var key summaryKey
		var m metrics
		if err := rows.Scan(&position, &key.ExerciseID, &key.Number, &key.blockID, &m.position, &m.weight, &m.reps, &m.minutes, &m.meters); err != nil {
			return err
		}
		if len(ids) == 0 || result.Exercises[len(ids)-1].Position != position {
			ids = append(ids, key.ExerciseID)
			keys = append(keys, key)
			result.Exercises = append(result.Exercises, domain.ExerciseResult{Position: position, ExerciseID: key.ExerciseID})
		}
		m.addCompletedTo(&result.Exercises[len(ids)-1])
	}
	if err := rows.Err(); err != nil {
		return err
	}
	items, err := s.Catalog.Lookup(ctx, tx, ownerID, ids)
	if err != nil {
		return err
	}
	for i, id := range ids {
		item, ok := items[id]
		if !ok {
			return errors.New("missing exercise in workout summary")
		}
		result.Exercises[i].Name = item.Name
		result.Exercises[i].IsBodyweight = item.IsBodyweight
	}
	if copied != nil {
		return loadComparisons(ctx, tx, ownerID, result, keys, copied)
	}
	return nil
}

func loadComparisons(ctx context.Context, tx pgx.Tx, ownerID int64, result *domain.Summary, keys []summaryKey, copied map[string]*domain.Performance) error {
	kinds := make(map[int64]bool)
	for i, key := range keys {
		if copied[key.blockID] == nil {
			kinds[key.ExerciseID] = result.Exercises[i].Cardio != nil
		}
	}
	history := make(map[domain.Occurrence]*domain.Performance)
	if err := loadHistory(ctx, tx, ownerID, result.ID, result.Date, kinds, history); err != nil {
		return err
	}
	for i, key := range keys {
		block := &result.Exercises[i]
		source := copied[key.blockID]
		if source == nil {
			source = history[key.Occurrence]
		}
		block.Comparison = block.Compare(source)
	}
	return nil
}

func (s Store) UpdateSummary(ctx context.Context, ownerID, id int64, details domain.Details, results []domain.ExerciseResult) (saved domain.Summary, err error) {
	err = pgx.BeginFunc(ctx, s.DB, func(tx pgx.Tx) error {
		if err := s.readSummary(ctx, tx, ownerID, id, true, &saved); err != nil {
			return err
		}
		if saved.Version != details.Version {
			if err := s.loadSummaryStats(ctx, tx, ownerID, &saved); err != nil {
				return err
			}
			return domain.ErrConflict
		}
		if err := saved.ValidateResults(results); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `
			UPDATE workouts.workouts
			SET completion_date=coalesce(completion_date, workout_date),
				completion_version=coalesce(completion_version, version),
				name=$3, workout_date=$4, notes=$5, version=version+1
			WHERE owner_id=$1 AND id=$2 AND status='completed'`,
			ownerID, id, details.Name, details.Date, details.Notes)
		if err != nil {
			return err
		}
		if err := updateResults(ctx, tx, id, results); err != nil {
			return err
		}
		details.Version++
		saved.Details = details
		for i, result := range results {
			saved.Exercises[i].Sets = result.Sets
			saved.Exercises[i].Cardio = result.Cardio
		}
		return s.loadSummaryStats(ctx, tx, ownerID, &saved)
	})
	return
}

// Update only completed rows. Positions are stable because editing the summary
// cannot change the structure of the original recording.
func updateResults(ctx context.Context, tx pgx.Tx, id int64, results []domain.ExerciseResult) error {
	var blocks, numbers, cardio []int32
	var reps, minutes []int32
	var weights, distances []*int32
	for _, block := range results {
		for _, set := range block.Sets {
			blocks = append(blocks, int32(block.Position))
			numbers = append(numbers, int32(set.Number))
			weights = append(weights, set.WeightGrams)
			reps = append(reps, set.Reps)
		}
		if c := block.Cardio; c != nil {
			cardio = append(cardio, int32(block.Position))
			minutes = append(minutes, *c.DurationMinutes)
			distances = append(distances, c.DistanceMeters)
		}
	}
	if len(numbers) > 0 {
		_, err := tx.Exec(ctx, `
			UPDATE workouts.workout_sets s SET weight_grams=i.weight, reps=i.reps
			FROM workouts.workout_exercises b,
				unnest($2::integer[], $3::integer[], $4::integer[], $5::integer[]) i(block, number, weight, reps)
			WHERE b.workout_id=$1 AND b.position=i.block AND s.workout_id=b.workout_id
				AND s.block_id=b.id AND s.position=i.number AND s.completed
				AND (s.weight_grams, s.reps) IS DISTINCT FROM (i.weight, i.reps)`, id, blocks, numbers, weights, reps)
		if err != nil {
			return err
		}
	}
	if len(cardio) > 0 {
		_, err := tx.Exec(ctx, `
			UPDATE workouts.workout_cardio_results c SET duration_minutes=i.minutes, distance_meters=i.distance
			FROM workouts.workout_exercises b,
				unnest($2::integer[], $3::integer[], $4::integer[]) i(block, minutes, distance)
			WHERE b.workout_id=$1 AND b.position=i.block AND c.workout_id=b.workout_id
				AND c.block_id=b.id AND c.completed
				AND (c.duration_minutes, c.distance_meters) IS DISTINCT FROM (i.minutes, i.distance)`, id, cardio, minutes, distances)
		return err
	}
	return nil
}
