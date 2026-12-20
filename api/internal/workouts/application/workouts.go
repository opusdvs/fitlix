package application

import (
	"context"
	"time"

	"github.com/opusdvs/fitlix/api/internal/workouts/domain"
)

type Store interface {
	CalendarDays(ctx context.Context, ownerID int64, from, until time.Time) ([]domain.CalendarDay, error)
	// Active reports whether the owner has a workout in progress.
	Active(ctx context.Context, ownerID int64) (workout domain.ActiveWorkout, found bool, err error)
	// Start atomically creates a workout or returns the existing one.
	Start(ctx context.Context, ownerID int64, start time.Time) (workout domain.ActiveWorkout, created bool, err error)
}

type Workouts struct{ Store Store }

func (w Workouts) Calendar(ctx context.Context, ownerID int64, first time.Time) (domain.Calendar, error) {
	days, err := w.Store.CalendarDays(ctx, ownerID, first, first.AddDate(0, 1, 0))
	if err != nil {
		return domain.Calendar{}, err
	}
	result := domain.Calendar{Days: days}
	for _, day := range days {
		result.CompletedCount += day.CompletedCount
		result.PlannedCount += day.PlannedCount
	}
	return result, nil
}

func (w Workouts) Active(ctx context.Context, ownerID int64) (domain.ActiveWorkout, bool, error) {
	return w.Store.Active(ctx, ownerID)
}

func (w Workouts) Start(ctx context.Context, ownerID int64, offsetMinutes int) (domain.ActiveWorkout, bool, error) {
	start, err := domain.LocalStart(time.Now(), offsetMinutes)
	if err != nil {
		return domain.ActiveWorkout{}, false, err
	}
	return w.Store.Start(ctx, ownerID, start)
}
