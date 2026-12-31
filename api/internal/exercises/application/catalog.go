package application

import (
	"context"

	"github.com/opusdvs/fitlix/api/internal/exercises/domain"
)

const recentWorkoutLimit = 3

// Reader includes archived exercises when resolving saved workouts.
type Reader interface {
	Lookup(ctx context.Context, ownerID int64, ids []int64) ([]domain.Exercise, error)
}

type Workouts interface {
	RecentExercises(ctx context.Context, ownerID int64, visibleIDs []int64, workoutLimit int) ([]domain.RecentExercise, error)
	LockActive(ctx context.Context, ownerID int64) error
	RemoveIncompatibleResults(ctx context.Context, ownerID, exerciseID int64, target domain.ExerciseType) error
}

type CatalogData interface {
	Visible(ctx context.Context, ownerID int64) ([]domain.Exercise, error)
	Update(ctx context.Context, ownerID, id int64, draft domain.Draft) (domain.Exercise, error)
	Archive(ctx context.Context, ownerID, id int64) error
}

type Transaction struct {
	Catalog  CatalogData
	Workouts Workouts
}

type Transactions interface {
	Read(context.Context, func(Transaction) error) error
	Write(context.Context, func(Transaction) error) error
}

type Store interface {
	// Insert returns the matching visible exercise and created=false on a duplicate.
	Insert(ctx context.Context, ownerID int64, draft domain.Draft) (item domain.Exercise, created bool, err error)
	SetFavorite(ctx context.Context, ownerID, id int64, favorite bool) error
	SetNote(ctx context.Context, ownerID, id int64, note string) error
}

type Catalog struct {
	Store        Store
	Transactions Transactions
}

func (c Catalog) List(ctx context.Context, ownerID int64) (domain.Catalog, error) {
	var result domain.Catalog
	// Read both lists in one snapshot so an archive cannot leave a dangling recent ID.
	err := c.Transactions.Read(ctx, func(tx Transaction) error {
		items, err := tx.Catalog.Visible(ctx, ownerID)
		if err != nil {
			return err
		}
		result.Items = items
		if len(items) == 0 {
			return nil
		}
		ids := make([]int64, len(items))
		for i, item := range items {
			ids[i] = item.ID
		}
		result.Recent, err = tx.Workouts.RecentExercises(ctx, ownerID, ids, recentWorkoutLimit)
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
	var item domain.Exercise
	err = c.Transactions.Write(ctx, func(tx Transaction) error {
		if err := tx.Workouts.RemoveIncompatibleResults(ctx, ownerID, id, draft.Type); err != nil {
			return err
		}
		var err error
		item, err = tx.Catalog.Update(ctx, ownerID, id, draft)
		return err
	})
	return item, err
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
	return c.Transactions.Write(ctx, func(tx Transaction) error {
		if err := tx.Workouts.LockActive(ctx, ownerID); err != nil {
			return err
		}
		return tx.Catalog.Archive(ctx, ownerID, id)
	})
}
