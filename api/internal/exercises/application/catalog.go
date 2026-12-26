package application

import (
	"context"

	"github.com/opusdvs/fitlix/api/internal/exercises/domain"
)

type Store interface {
	List(ctx context.Context, ownerID int64) ([]domain.Exercise, error)
	// Insert returns the matching visible exercise and created=false on a duplicate.
	Insert(ctx context.Context, ownerID int64, draft domain.Draft) (item domain.Exercise, created bool, err error)
	Update(ctx context.Context, ownerID, id int64, draft domain.Draft) (domain.Exercise, error)
	SetFavorite(ctx context.Context, ownerID, id int64, favorite bool) error
	Archive(ctx context.Context, ownerID, id int64) error
}

type Catalog struct{ Store Store }

func (c Catalog) List(ctx context.Context, ownerID int64) ([]domain.Exercise, error) {
	return c.Store.List(ctx, ownerID)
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

func (c Catalog) Archive(ctx context.Context, ownerID, id int64) error {
	return c.Store.Archive(ctx, ownerID, id)
}
