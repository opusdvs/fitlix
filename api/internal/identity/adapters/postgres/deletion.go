package postgres

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
	"github.com/opusdvs/fitlix/api/internal/identity/domain"
)

type Deletion struct{ Tx pgx.Tx }

func (d Deletion) LockCode(ctx context.Context, target domain.CodeTarget) (int64, []byte, error) {
	if err := lockEmail(ctx, d.Tx, target.Email); err != nil {
		return 0, nil, err
	}
	userID, err := lockSession(ctx, d.Tx, target)
	if err != nil {
		return 0, nil, err
	}
	var stored []byte
	err = d.Tx.QueryRow(ctx, `
		SELECT digest FROM identity.deletion_codes
		WHERE session_digest=$1 AND attempts_left>0 AND expires_at>clock_timestamp()
		FOR UPDATE`, target.SessionDigest).Scan(&stored)
	if errors.Is(err, pgx.ErrNoRows) {
		return userID, nil, nil
	}
	return userID, stored, err
}

func (d Deletion) RecordFailure(ctx context.Context, target domain.CodeTarget) error {
	_, err := d.Tx.Exec(ctx, `
		UPDATE identity.deletion_codes SET attempts_left=attempts_left-1
		WHERE session_digest=$1`, target.SessionDigest)
	return err
}

func (d Deletion) ClearCodes(ctx context.Context, email string) error {
	if _, err := d.Tx.Exec(ctx, "DELETE FROM identity.login_codes WHERE email=$1", email); err != nil {
		return err
	}
	_, err := d.Tx.Exec(ctx, "DELETE FROM identity.code_requests WHERE email=$1", email)
	return err
}

func (d Deletion) DeleteUser(ctx context.Context, userID int64) error {
	// Sessions and their deletion codes are removed by foreign key cascades.
	result, err := d.Tx.Exec(ctx, "DELETE FROM identity.users WHERE id=$1", userID)
	if err != nil {
		return err
	}
	if result.RowsAffected() != 1 {
		return domain.ErrUnauthorized
	}
	return nil
}
