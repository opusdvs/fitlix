package postgres

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/opusdvs/fitlix/api/internal/workouts/domain"
)

func (s Store) Overview(ctx context.Context, ownerID int64, date time.Time) (result domain.Overview, err error) {
	// All cards and counts must reflect the same snapshot.
	err = pgx.BeginTxFunc(ctx, s.DB, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly}, func(tx pgx.Tx) error {
		var err error
		result, err = overviewCounts(ctx, tx, ownerID, date)
		if err != nil {
			return err
		}
		var planIDs, activeIDs, resultIDs []int64
		if result.ActiveWorkout != nil {
			activeIDs, err = overviewProgress(ctx, tx, ownerID, result.ActiveWorkout)
			if err != nil {
				return err
			}
		}
		if result.PlannedCount > 0 {
			result.Plans, planIDs, err = overviewPlans(ctx, tx, ownerID, date)
			if err != nil {
				return err
			}
		}
		if result.LastCompleted != nil {
			resultIDs, err = overviewResults(ctx, tx, ownerID, result.LastCompleted)
			if err != nil {
				return err
			}
		}
		ids := append(append(planIDs, activeIDs...), resultIDs...)
		if len(ids) == 0 {
			return nil
		}
		items, err := s.Catalog.Lookup(ctx, tx, ownerID, ids)
		if err != nil {
			return err
		}
		for _, plan := range result.Plans {
			for i := range plan.Exercises {
				item, ok := items[planIDs[0]]
				if !ok {
					return errors.New("missing exercise in overview plan")
				}
				plan.Exercises[i].Name = item.Name
				planIDs = planIDs[1:]
			}
		}
		for i, id := range activeIDs {
			item, ok := items[id]
			if !ok {
				return errors.New("missing exercise in active workout")
			}
			block := &result.ActiveWorkout.Exercises[i]
			block.Name, block.Type = item.Name, item.Type
		}
		for i, id := range resultIDs {
			item, ok := items[id]
			if !ok {
				return errors.New("missing exercise in last workout")
			}
			result.LastCompleted.Exercises[i].Name = item.Name
		}
		return nil
	})
	return
}

func overviewCounts(ctx context.Context, tx pgx.Tx, ownerID int64, date time.Time) (domain.Overview, error) {
	monday := date.AddDate(0, 0, -(int(date.Weekday())+6)%7)
	// ROLLUP returns one total row with a NULL date even when the week is empty.
	rows, err := tx.Query(ctx, `
		SELECT (SELECT id FROM workouts.workouts WHERE owner_id=$1 AND status='active'),
		       (SELECT id FROM workouts.workouts
		        WHERE owner_id=$1 AND status='completed'
		        ORDER BY workout_date DESC, id DESC LIMIT 1),
		       workout_date, count(*) FILTER (WHERE status='completed'), count(*) FILTER (WHERE status='planned')
		FROM workouts.workouts
		WHERE owner_id=$1 AND workout_date >= $2 AND workout_date < $3 AND status IN ('completed','planned')
		GROUP BY ROLLUP (workout_date)
		ORDER BY workout_date`, ownerID, monday, monday.AddDate(0, 0, 7))
	if err != nil {
		return domain.Overview{}, err
	}
	defer rows.Close()
	var result domain.Overview
	var activeID, lastID *int64
	for rows.Next() {
		var day *time.Time
		var counts domain.DayCounts
		if err := rows.Scan(&activeID, &lastID, &day, &counts.CompletedCount, &counts.PlannedCount); err != nil {
			return domain.Overview{}, err
		}
		if day == nil {
			if activeID != nil {
				result.ActiveWorkout = &domain.OverviewActive{ID: *activeID}
			}
			if lastID != nil {
				result.LastCompleted = &domain.OverviewCompleted{ID: *lastID}
			}
			result.Week.CompletedCount = counts.CompletedCount
			result.Week.PlannedCount = counts.PlannedCount
			continue
		}
		if day.Equal(date) {
			result.PlannedCount = counts.PlannedCount
		}
		counts.Date = day.Format(time.DateOnly)
		result.Week.Days = append(result.Week.Days, counts)
	}
	return result, rows.Err()
}

func overviewPlans(ctx context.Context, tx pgx.Tx, ownerID int64, date time.Time) ([]domain.OverviewPlan, []int64, error) {
	rows, err := tx.Query(ctx, `
		SELECT w.id, w.version, w.name, b.exercise_id,
		       (SELECT count(*) FROM workouts.plan_set_goals g WHERE g.workout_id=w.id AND g.block_id=b.id),
		       c.duration_minutes, c.distance_meters
		FROM workouts.workouts w
		LEFT JOIN workouts.workout_exercises b ON b.workout_id=w.id
		LEFT JOIN workouts.plan_cardio_goals c ON c.workout_id=w.id AND c.block_id=b.id
		WHERE w.owner_id=$1 AND w.workout_date=$2 AND w.status='planned'
		ORDER BY w.id, b.position`, ownerID, date)
	if err != nil {
		return nil, nil, err
	}
	defer rows.Close()
	var plans []domain.OverviewPlan
	var ids []int64
	for rows.Next() {
		var plan domain.OverviewPlan
		var id *int64
		var exercise domain.OverviewExercise
		if err := rows.Scan(&plan.ID, &plan.Version, &plan.Name, &id, &exercise.SetCount, &exercise.DurationMinutes, &exercise.DistanceMeters); err != nil {
			return nil, nil, err
		}
		if len(plans) == 0 || plans[len(plans)-1].ID != plan.ID {
			plans = append(plans, plan)
		}
		if id != nil {
			current := &plans[len(plans)-1]
			current.Exercises = append(current.Exercises, exercise)
			ids = append(ids, *id)
		}
	}
	return plans, ids, rows.Err()
}

func overviewProgress(ctx context.Context, tx pgx.Tx, ownerID int64, active *domain.OverviewActive) ([]int64, error) {
	// A new training session can have neither blocks nor results.
	rows, err := tx.Query(ctx, `
		SELECT w.version, w.workout_date, w.started_at, w.utc_offset_minutes, w.name, coalesce(b.position, 0), b.exercise_id,
		       sets.total, sets.done, coalesce(c.completed, false)
		FROM workouts.workouts w
		LEFT JOIN workouts.workout_exercises b ON b.workout_id=w.id
		CROSS JOIN LATERAL (
			SELECT count(*) AS total, count(*) FILTER (WHERE s.completed) AS done
			FROM workouts.workout_sets s WHERE s.workout_id=b.workout_id AND s.block_id=b.id
		) sets
		LEFT JOIN workouts.workout_cardio_results c ON c.workout_id=b.workout_id AND c.block_id=b.id
		WHERE w.owner_id=$1 AND w.id=$2 AND w.status='active'
		ORDER BY b.position`, ownerID, active.ID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var date time.Time
	var offset int
	var ids []int64
	for rows.Next() {
		var id *int64
		var block domain.OverviewProgress
		if err := rows.Scan(&active.Version, &date, &active.StartedAt, &offset, &active.Name, &block.Position, &id,
			&block.SetCount, &block.CompletedSetCount, &block.CardioCompleted); err != nil {
			return nil, err
		}
		if id != nil {
			active.Exercises = append(active.Exercises, block)
			ids = append(ids, *id)
		}
	}
	active.Date = date.Format(time.DateOnly)
	active.StartedAt = active.StartedAt.In(time.FixedZone("", offset*60))
	return ids, rows.Err()
}

func overviewResults(ctx context.Context, tx pgx.Tx, ownerID int64, last *domain.OverviewCompleted) ([]int64, error) {
	// Use the original block positions and saved metrics even if an exercise has changed type.
	rows, err := tx.Query(ctx, `
		SELECT w.version, w.workout_date, w.name, b.position, b.exercise_id,
		       s.position, s.weight_grams, s.reps, c.duration_minutes, c.distance_meters
		FROM workouts.workouts w
		JOIN workouts.workout_exercises b ON b.workout_id=w.id
		LEFT JOIN workouts.workout_sets s ON s.workout_id=b.workout_id AND s.block_id=b.id AND s.completed
		LEFT JOIN workouts.workout_cardio_results c
		       ON c.workout_id=b.workout_id AND c.block_id=b.id AND c.completed
		WHERE w.owner_id=$1 AND w.id=$2 AND w.status='completed' AND (s.completed OR c.completed)
		ORDER BY b.position, s.position`, ownerID, last.ID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var date time.Time
	var ids []int64
	for rows.Next() {
		var id int64
		var block domain.OverviewResult
		var m metrics
		if err := rows.Scan(&last.Version, &date, &last.Name, &block.Position, &id,
			&m.position, &m.weight, &m.reps, &block.DurationMinutes, &block.DistanceMeters); err != nil {
			return nil, err
		}
		if len(ids) == 0 || last.Exercises[len(ids)-1].Position != block.Position {
			last.Exercises = append(last.Exercises, block)
			ids = append(ids, id)
		}
		if m.position != nil {
			current := &last.Exercises[len(ids)-1]
			current.Sets = append(current.Sets, domain.SetResult{Number: *m.position, WeightGrams: m.weight, Reps: *m.reps})
			current.SetCount++
		}
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if len(ids) == 0 {
		return nil, errors.New("last workout has no completed exercises")
	}
	last.Date = date.Format(time.DateOnly)
	return ids, nil
}
