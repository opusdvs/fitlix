package postgres

import (
	"context"
	"time"

	"github.com/opusdvs/fitlix/api/internal/workouts/domain"
)

func (s Store) CalendarDays(ctx context.Context, ownerID int64, from, until time.Time) ([]domain.CalendarDay, error) {
	rows, err := s.DB.Query(ctx, `
		SELECT workout_date, count(*) FILTER (WHERE status='completed'), count(*) FILTER (WHERE status='planned')
		FROM workouts.workouts
		WHERE owner_id=$1 AND workout_date >= $2 AND workout_date < $3 AND status IN ('completed','planned')
		GROUP BY workout_date
		ORDER BY workout_date`, ownerID, from, until)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var days []domain.CalendarDay
	for rows.Next() {
		var date time.Time
		var day domain.CalendarDay
		if err := rows.Scan(&date, &day.CompletedCount, &day.PlannedCount); err != nil {
			return nil, err
		}
		day.Date = date.Format(time.DateOnly)
		days = append(days, day)
	}
	return days, rows.Err()
}
