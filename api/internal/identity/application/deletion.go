package application

import (
	"context"
	"crypto/hmac"
	"errors"

	"github.com/opusdvs/fitlix/api/internal/identity/domain"
)

type DeletionStore interface {
	// LockCode rechecks the session and returns a nil digest for an expired or exhausted code.
	LockCode(ctx context.Context, target domain.CodeTarget) (userID int64, digest []byte, err error)
	RecordFailure(ctx context.Context, target domain.CodeTarget) error
	ClearCodes(ctx context.Context, email string) error
	DeleteUser(ctx context.Context, userID int64) error
}

type AccountData interface {
	DeleteForUser(ctx context.Context, userID int64) error
}

type Deletion struct {
	Identity  DeletionStore
	Workouts  AccountData
	Exercises AccountData
}

type Deletions interface {
	Write(context.Context, func(Deletion) error) error
}

var errIncompleteDeletion = errors.New("account deletion requires all modules")

func (a Auth) DeleteAccount(ctx context.Context, token, csrf, code string) error {
	target, err := a.deletionTarget(ctx, token, csrf)
	if err != nil {
		return err
	}
	if !domain.ValidCode.MatchString(code) {
		return domain.ErrInvalidRequest
	}
	if a.Deletions == nil {
		return errIncompleteDeletion
	}
	digest := a.digest(target, code)
	var verified bool
	err = a.Deletions.Write(ctx, func(tx Deletion) error {
		if tx.Identity == nil || tx.Workouts == nil || tx.Exercises == nil {
			return errIncompleteDeletion
		}
		userID, stored, err := tx.Identity.LockCode(ctx, target)
		if err != nil || stored == nil {
			return err
		}
		if !hmac.Equal(stored, digest) {
			// Commit the failed attempt before reporting an invalid code.
			return tx.Identity.RecordFailure(ctx, target)
		}
		verified = true
		if err := tx.Identity.ClearCodes(ctx, target.Email); err != nil {
			return err
		}
		if err := tx.Workouts.DeleteForUser(ctx, userID); err != nil {
			return err
		}
		if err := tx.Exercises.DeleteForUser(ctx, userID); err != nil {
			return err
		}
		return tx.Identity.DeleteUser(ctx, userID)
	})
	if err != nil {
		return err
	}
	if !verified {
		return domain.ErrInvalidCode
	}
	return nil
}
