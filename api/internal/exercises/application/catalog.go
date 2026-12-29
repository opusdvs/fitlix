package application

import (
	"context"

	"github.com/opusdvs/fitlix/api/internal/exercises/domain"
)

const recentWorkoutLimit = 3

// ReadRecent uses the same owner's workout history as the open catalog snapshot.
type ReadRecent func(visibleIDs []int64, workoutLimit int) ([]domain.RecentExercise, error)
type ReadCatalog func(items []domain.Exercise, recent ReadRecent) error

type Store interface {
	ReadSnapshot(ctx context.Context, ownerID int64, read ReadCatalog) error
	// Insert returns the matching visible exercise and created=false on a duplicate.
	Insert(ctx context.Context, ownerID int64, draft domain.Draft) (item domain.Exercise, created bool, err error)
	Update(ctx context.Context, ownerID, id int64, draft domain.Draft) (domain.Exercise, error)
	SetFavorite(ctx context.Context, ownerID, id int64, favorite bool) error
	SetNote(ctx context.Context, ownerID, id int64, note string) error
	Archive(ctx context.Context, ownerID, id int64) error
}

type Catalog struct{ Store Store }

func (c Catalog) List(ctx context.Context, ownerID int64) (domain.Catalog, error) {
	var result domain.Catalog
	err := c.Store.ReadSnapshot(ctx, ownerID, func(items []domain.Exercise, recent ReadRecent) error {
		result.Items = items
		if len(items) == 0 {
			return nil
		}
		ids := make([]int64, len(items))
		for i, item := range items {
			ids[i] = item.ID
		}
		var err error
		result.Recent, err = recent(ids, recentWorkoutLimit)
		return err
	})
	return result, err
}

func (c Catalog) Create(ctx context.Context, ownerID int64, draft domain.Draft) (domain.Exercise, bool, error) {
	draft, err := draft.Normalize()
	if err != nil {
		return domain.Exercise{}, false, err
	}
	return c.Store.Insert(ctx, ownerID, draft)
}

func (c Catalog) Update(ctx context.Context, ownerID, id int64, draft domain.Draft) (domain.Exercise, error) {
	draft, err := draft.Normalize()
	if err != nil {
		return domain.Exercise{}, err
	}
	return c.Store.Update(ctx, ownerID, id, draft)
}

func (c Catalog) SetFavorite(ctx context.Context, ownerID, id int64, favorite bool) error {
	return c.Store.SetFavorite(ctx, ownerID, id, favorite)
}

// Only an explicit deletion may clear a note.
func (c Catalog) ChangeNote(ctx context.Context, ownerID, id int64, note *string) error {
	if note == nil {
		return c.Store.SetNote(ctx, ownerID, id, "")
	}
	if !domain.ValidNote(*note) {
		return domain.ErrInvalidExercise
	}
	return c.Store.SetNote(ctx, ownerID, id, *note)
}

func (c Catalog) Archive(ctx context.Context, ownerID, id int64) error {
	return c.Store.Archive(ctx, ownerID, id)
}
