package application

import (
	"context"
	"time"

	"github.com/opusdvs/fitlix/api/internal/workouts/domain"
)

type Store interface {
	ExerciseHistory(ctx context.Context, ownerID, exerciseID int64, countOnly bool) (domain.ExerciseHistory, error)
	StartPlan(ctx context.Context, ownerID, id int64, version int32, start domain.WorkoutStart) (domain.ActiveWorkout, bool, error)
	Repeat(ctx context.Context, ownerID, id int64, version int32, start domain.WorkoutStart) (domain.ActiveWorkout, bool, error)
	UpdatePlan(ctx context.Context, ownerID int64, previous domain.Plan, details domain.Details, blocks []domain.Block) (domain.Plan, bool, error)
	DeletePlan(ctx context.Context, ownerID, id int64, version int32) (bool, error)
	InsertPlan(ctx context.Context, ownerID, copyFrom int64, requestID string, details domain.Details, blocks []domain.Block) (domain.Plan, bool, error)
	PlanByRequest(ctx context.Context, ownerID int64, requestID string) (domain.Plan, bool, error)
	Plan(ctx context.Context, ownerID, id int64) (domain.Plan, error)
	PlanCopy(ctx context.Context, ownerID, id int64) (domain.Plan, error)
	Overview(ctx context.Context, ownerID int64, date time.Time) (domain.Overview, error)
	CalendarDays(ctx context.Context, ownerID int64, from, until time.Time) ([]domain.CalendarDay, error)
	UpdateSummary(ctx context.Context, ownerID, id int64, details domain.Details, results []domain.ExerciseResult) (domain.Summary, error)
	Summary(ctx context.Context, ownerID, id int64) (domain.Summary, error)
	DeleteSummary(ctx context.Context, ownerID, id int64, version int32) (bool, error)
	// Complete returns the active snapshot on a version conflict.
	Complete(ctx context.Context, ownerID, id int64, version int32, finishedAt time.Time) (domain.Completion, *domain.ActiveWorkout, error)
	// Cancel deletes only the matching active version, returning the current workout on conflict.
	Cancel(ctx context.Context, ownerID, id int64, version int32) (domain.ActiveWorkout, error)
	// Active reports whether the owner has a workout in progress.
	Active(ctx context.Context, ownerID int64) (workout domain.ActiveWorkout, found bool, err error)
	// Start atomically creates a workout or returns the existing one.
	Start(ctx context.Context, ownerID int64, start domain.WorkoutStart, blocks []domain.Block) (workout domain.ActiveWorkout, created bool, err error)
	// UpdateDetails only writes to the owner's active workout at the supplied version.
	UpdateDetails(ctx context.Context, ownerID, id int64, details domain.Details) (workout domain.ActiveWorkout, updated bool, err error)
	UpdateExercises(ctx context.Context, ownerID, id int64, version int32, blocks []domain.Block) (workout domain.ActiveWorkout, updated bool, err error)
}

type Workouts struct{ Store Store }

func (w Workouts) ExerciseHistory(ctx context.Context, ownerID, exerciseID int64, countOnly bool) (domain.ExerciseHistory, error) {
	return w.Store.ExerciseHistory(ctx, ownerID, exerciseID, countOnly)
}

func (w Workouts) Overview(ctx context.Context, ownerID int64, date time.Time) (domain.Overview, error) {
	return w.Store.Overview(ctx, ownerID, date)
}

func (w Workouts) Calendar(ctx context.Context, ownerID int64, first time.Time) (domain.Calendar, error) {
	days, err := w.Store.CalendarDays(ctx, ownerID, first, first.AddDate(0, 1, 0))
	if err != nil {
		return domain.Calendar{}, err
	}
	result := domain.Calendar{Days: days}
	for _, day := range days {
		result.CompletedCount += len(day.Completed)
		result.PlannedCount += len(day.Plans)
	}
	return result, nil
}

func (w Workouts) byID(ctx context.Context, ownerID, id int64) (domain.ActiveWorkout, error) {
	active, found, err := w.Store.Active(ctx, ownerID)
	if err != nil {
		return domain.ActiveWorkout{}, err
	}
	if !found || active.ID != id {
		return domain.ActiveWorkout{}, domain.ErrNotFound
	}
	return active, nil
}

func (w Workouts) UpdateDetails(ctx context.Context, ownerID, id int64, details domain.Details) (domain.ActiveWorkout, error) {
	active, err := w.byID(ctx, ownerID, id)
	if err != nil {
		return domain.ActiveWorkout{}, err
	}
	if err := details.Validate(time.Now(), active.StartedAt); err != nil {
		return domain.ActiveWorkout{}, err
	}
	if active.Version != details.Version {
		return active, domain.ErrConflict
	}
	updated, ok, err := w.Store.UpdateDetails(ctx, ownerID, id, details)
	return w.afterUpdate(ctx, ownerID, id, updated, ok, err)
}

func (w Workouts) UpdateExercises(ctx context.Context, ownerID, id int64, version int32, blocks []domain.Block) (domain.ActiveWorkout, error) {
	if version < 1 || domain.ValidateBlocks(blocks, true) != nil {
		return domain.ActiveWorkout{}, domain.ErrInvalidExercises
	}
	updated, ok, err := w.Store.UpdateExercises(ctx, ownerID, id, version, blocks)
	return w.afterUpdate(ctx, ownerID, id, updated, ok, err)
}

func (w Workouts) afterUpdate(ctx context.Context, ownerID, id int64, updated domain.ActiveWorkout, ok bool, err error) (domain.ActiveWorkout, error) {
	if err != nil || ok {
		return updated, err
	}
	// The guarded update lost a race. Only return the same owner's matching workout.
	active, err := w.byID(ctx, ownerID, id)
	if err != nil {
		return domain.ActiveWorkout{}, err
	}
	return active, domain.ErrConflict
}

func (w Workouts) Active(ctx context.Context, ownerID int64) (domain.ActiveWorkout, bool, error) {
	return w.Store.Active(ctx, ownerID)
}

func (w Workouts) Start(ctx context.Context, ownerID int64, offsetMinutes int, date *string, blocks []domain.Block) (domain.ActiveWorkout, bool, error) {
	start, err := domain.LocalStart(time.Now(), offsetMinutes, date)
	if err != nil {
		return domain.ActiveWorkout{}, false, err
	}
	if err := domain.ValidateBlocks(blocks, false); err != nil {
		return domain.ActiveWorkout{}, false, err
	}
	return w.Store.Start(ctx, ownerID, start, blocks)
}

func (w Workouts) Complete(ctx context.Context, ownerID, id int64, version int32) (domain.Completion, *domain.ActiveWorkout, error) {
	if version < 1 {
		return domain.Completion{}, nil, domain.ErrInvalidDetails
	}
	return w.Store.Complete(ctx, ownerID, id, version, time.Now())
}

func (w Workouts) Cancel(ctx context.Context, ownerID, id int64, version int32) (domain.ActiveWorkout, error) {
	if version < 1 {
		return domain.ActiveWorkout{}, domain.ErrInvalidDetails
	}
	return w.Store.Cancel(ctx, ownerID, id, version)
}

func (w Workouts) Summary(ctx context.Context, ownerID, id int64) (domain.Summary, error) {
	return w.Store.Summary(ctx, ownerID, id)
}

func (w Workouts) DeleteSummary(ctx context.Context, ownerID, id int64, version int32) (domain.Summary, error) {
	if version < 1 {
		return domain.Summary{}, domain.ErrInvalidDetails
	}
	deleted, err := w.Store.DeleteSummary(ctx, ownerID, id, version)
	if err != nil || deleted {
		return domain.Summary{}, err
	}
	current, err := w.Store.Summary(ctx, ownerID, id)
	if err != nil {
		return domain.Summary{}, err
	}
	return current, domain.ErrConflict
}

func (w Workouts) Plan(ctx context.Context, ownerID, id int64) (domain.Plan, error) {
	return w.Store.Plan(ctx, ownerID, id)
}

func (w Workouts) PlanCopy(ctx context.Context, ownerID, id int64) (domain.Plan, error) {
	source, err := w.Store.PlanCopy(ctx, ownerID, id)
	if err != nil {
		return domain.Plan{}, err
	}
	return source, source.ValidateExerciseTypes()
}

func (w Workouts) CreatePlan(ctx context.Context, ownerID, copyFrom int64, requestID string, offsetMinutes int, details domain.Details, blocks []domain.Block) (domain.Plan, bool, error) {
	allowed, err := details.CanCreatePlan(time.Now(), offsetMinutes, requestID)
	if err != nil {
		return domain.Plan{}, false, err
	}
	if err := domain.ValidateBlocks(blocks, false); err != nil {
		return domain.Plan{}, false, err
	}
	details.Version = 1
	if allowed {
		plan, created, err := w.Store.InsertPlan(ctx, ownerID, copyFrom, requestID, details, blocks)
		if err != nil || created {
			return plan, created, err
		}
	}
	// A separate read sees the winner of a concurrent insert, even if the
	// original response was lost and the selected date has since passed.
	saved, found, err := w.Store.PlanByRequest(ctx, ownerID, requestID)
	if err != nil {
		return domain.Plan{}, false, err
	}
	if !found {
		return domain.Plan{}, false, domain.ErrInvalidDetails
	}
	if !saved.Matches(details, blocks) {
		return domain.Plan{}, false, domain.ErrPlanConflict
	}
	return saved, false, nil
}

func (w Workouts) UpdatePlan(ctx context.Context, ownerID, id int64, offsetMinutes int, details domain.Details, blocks []domain.Block) (domain.Plan, error) {
	if details.Version < 1 || domain.ValidateBlocks(blocks, false) != nil {
		return domain.Plan{}, domain.ErrInvalidDetails
	}
	previous, err := w.Store.Plan(ctx, ownerID, id)
	if err != nil {
		return domain.Plan{}, err
	}
	if details.Version != previous.Version {
		return previous, domain.ErrConflict
	}
	if err := details.ValidatePlanEdit(previous.Date, time.Now(), offsetMinutes); err != nil {
		return domain.Plan{}, err
	}
	plan, updated, err := w.Store.UpdatePlan(ctx, ownerID, previous, details, blocks)
	if err != nil || updated {
		return plan, err
	}
	return w.planConflict(ctx, ownerID, id)
}

func (w Workouts) DeletePlan(ctx context.Context, ownerID, id int64, version int32) (domain.Plan, error) {
	if version < 1 {
		return domain.Plan{}, domain.ErrInvalidDetails
	}
	deleted, err := w.Store.DeletePlan(ctx, ownerID, id, version)
	if err != nil || deleted {
		return domain.Plan{}, err
	}
	return w.planConflict(ctx, ownerID, id)
}

func (w Workouts) planConflict(ctx context.Context, ownerID, id int64) (domain.Plan, error) {
	current, err := w.Store.Plan(ctx, ownerID, id)
	if err != nil {
		return domain.Plan{}, err
	}
	return current, domain.ErrConflict
}

func (w Workouts) StartPlan(ctx context.Context, ownerID, id int64, version int32, offsetMinutes int) (domain.ActiveWorkout, bool, error) {
	start, err := domain.StartFromRecord(time.Now(), version, offsetMinutes)
	if err != nil {
		return domain.ActiveWorkout{}, false, err
	}
	return w.Store.StartPlan(ctx, ownerID, id, version, start)
}

func (w Workouts) Repeat(ctx context.Context, ownerID, id int64, version int32, offsetMinutes int) (domain.ActiveWorkout, bool, error) {
	start, err := domain.StartFromRecord(time.Now(), version, offsetMinutes)
	if err != nil {
		return domain.ActiveWorkout{}, false, err
	}
	return w.Store.Repeat(ctx, ownerID, id, version, start)
}

func (w Workouts) UpdateSummary(ctx context.Context, ownerID, id int64, offset int, details domain.Details, results []domain.ExerciseResult) (domain.Summary, error) {
	if err := details.ValidateSummaryEdit(time.Now(), offset); err != nil {
		return domain.Summary{}, err
	}
	return w.Store.UpdateSummary(ctx, ownerID, id, details, results)
}
