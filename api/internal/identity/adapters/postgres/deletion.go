package postgres

import (
	"context"
	"crypto/hmac"
	"errors"

	"github.com/jackc/pgx/v5"
	"github.com/opusdvs/fitlix/api/internal/identity/domain"
)

func (s Store) DeleteAccount(ctx context.Context, target domain.CodeTarget, codeDigest []byte) error {
	var deleted bool
	err := pgx.BeginFunc(ctx, s.DB, func(tx pgx.Tx) error {
		if err := lockEmail(ctx, tx, target.Email); err != nil {
			return err
		}
		userID, err := lockSession(ctx, tx, target)
		if err != nil {
			return err
		}
		var stored []byte
		err = tx.QueryRow(ctx, `
			SELECT digest FROM identity.deletion_codes
			WHERE session_digest=$1 AND attempts_left>0 AND expires_at>clock_timestamp()
			FOR UPDATE`, target.SessionDigest).Scan(&stored)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return err
		}
		if !hmac.Equal(stored, codeDigest) {
			// Commit the failed attempt before reporting an invalid code.
			_, err = tx.Exec(ctx, `
				UPDATE identity.deletion_codes SET attempts_left=attempts_left-1
				WHERE session_digest=$1`, target.SessionDigest)
			return err
		}

		if _, err = tx.Exec(ctx, "DELETE FROM identity.login_codes WHERE email=$1", target.Email); err != nil {
			return err
		}
		if _, err = tx.Exec(ctx, "DELETE FROM identity.code_requests WHERE email=$1", target.Email); err != nil {
			return err
		}
		if s.Workouts != nil {
			if err := s.Workouts.DeleteForUser(ctx, tx, userID); err != nil {
				return err
			}
		}
		if s.Exercises != nil {
			if err := s.Exercises.DeleteForUser(ctx, tx, userID); err != nil {
				return err
			}
		}
		// Sessions and their deletion codes are removed by foreign key cascades.
		result, err := tx.Exec(ctx, "DELETE FROM identity.users WHERE id=$1", userID)
		if err != nil {
			return err
		}
		if result.RowsAffected() != 1 {
			return domain.ErrUnauthorized
		}
		deleted = true
		return nil
	})
	if err != nil {
		return err
	}
	if !deleted {
		return domain.ErrInvalidCode
	}
	return nil
}
