package application

import (
	"context"
	"time"

	"github.com/opusdvs/fitlix/api/internal/workouts/domain"
)

type Store interface {
	// Active reports whether the owner has a workout in progress.
	Active(ctx context.Context, ownerID int64) (workout domain.ActiveWorkout, found bool, err error)
	// Start atomically creates a workout or returns the existing one.
	Start(ctx context.Context, ownerID int64, start time.Time) (workout domain.ActiveWorkout, created bool, err error)
}

type Workouts struct{ Store Store }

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
