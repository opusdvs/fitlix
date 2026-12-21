package postgres

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/opusdvs/fitlix/api/internal/workouts/domain"
)

func (s Store) CalendarDays(ctx context.Context, ownerID int64, from, until time.Time) (days []domain.CalendarDay, err error) {
	err = pgx.BeginTxFunc(ctx, s.DB, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly}, func(tx pgx.Tx) error {
		// Count sets per block first so a block with multiple sets counts as one exercise.
		rows, err := tx.Query(ctx, `
			SELECT w.workout_date, w.id, w.status, w.name, w.version,
			       CASE WHEN w.status='planned' THEN w.notes ELSE '' END,
			       array_agg(b.exercise_id ORDER BY b.position) FILTER (WHERE w.status='planned' AND b.id IS NOT NULL),
			       array_agg((SELECT count(*) FROM workouts.plan_set_goals g
			                  WHERE g.workout_id=w.id AND g.block_id=b.id) ORDER BY b.position)
			           FILTER (WHERE w.status='planned' AND b.id IS NOT NULL),
			       array_agg(goal.duration_minutes ORDER BY b.position) FILTER (WHERE w.status='planned' AND b.id IS NOT NULL),
			       count(*) FILTER (WHERE sets.done>0 OR c.completed),
			       coalesce(sum(sets.done), 0)::bigint, coalesce(sum(c.duration_minutes), 0), sum(c.distance_meters)
			FROM workouts.workouts w
			LEFT JOIN workouts.workout_exercises b ON b.workout_id=w.id
			LEFT JOIN workouts.plan_cardio_goals goal ON goal.workout_id=w.id AND goal.block_id=b.id AND w.status='planned'
			LEFT JOIN LATERAL (
				SELECT count(*) AS done FROM workouts.workout_sets s
				WHERE s.workout_id=b.workout_id AND s.block_id=b.id AND s.completed
			) sets ON w.status='completed'
			LEFT JOIN workouts.workout_cardio_results c
			       ON c.workout_id=b.workout_id AND c.block_id=b.id AND c.completed AND w.status='completed'
			WHERE w.owner_id=$1 AND w.workout_date >= $2 AND w.workout_date < $3 AND w.status IN ('completed','planned')
			GROUP BY w.id ORDER BY w.workout_date, w.id`, ownerID, from, until)
		if err != nil {
			return err
		}
		defer rows.Close()
		var exerciseIDs []int64
		for rows.Next() {
			var date time.Time
			var id int64
			var status, name, notes string
			var version int32
			var ids, counts []int64
			var minutes []*int32
			var result domain.CalendarResult
			if err := rows.Scan(&date, &id, &status, &name, &version, &notes, &ids, &counts, &minutes,
				&result.ExerciseCount, &result.SetCount, &result.DurationMinutes, &result.DistanceMeters); err != nil {
				return err
			}
			key := date.Format(time.DateOnly)
			if len(days) == 0 || days[len(days)-1].Date != key {
				days = append(days, domain.CalendarDay{Date: key})
			}
			day := &days[len(days)-1]
			if status == "completed" {
				day.Completed = append(day.Completed, domain.CalendarCompleted{ID: id, Version: version, Name: name, Result: result})
			} else {
				goals := make([]domain.CalendarGoal, len(ids))
				for i := range goals {
					goals[i] = domain.CalendarGoal{SetCount: counts[i], DurationMinutes: minutes[i]}
				}
				day.Plans = append(day.Plans, domain.CalendarPlan{
					ID: id, Version: version, Name: name, Notes: notes, Exercises: make([]string, len(ids)), Goals: goals,
				})
				exerciseIDs = append(exerciseIDs, ids...)
			}
		}
		if err := rows.Err(); err != nil || len(exerciseIDs) == 0 {
			return err
		}
		items, err := s.Catalog.Lookup(ctx, tx, ownerID, exerciseIDs)
		if err != nil {
			return err
		}
		// The ids follow the plans in date, workout and block order, including repeats.
		for _, day := range days {
			for _, plan := range day.Plans {
				for i := range plan.Exercises {
					item, ok := items[exerciseIDs[0]]
					if !ok {
						return errors.New("missing exercise in calendar plan")
					}
					plan.Exercises[i] = item.Name
					exerciseIDs = exerciseIDs[1:]
				}
			}
		}
		return nil
	})
	return
}
