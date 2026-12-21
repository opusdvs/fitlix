package postgres

import (
	"context"
	"crypto/hmac"
	"errors"
	"net/netip"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/opusdvs/fitlix/api/internal/identity/domain"
)

type AccountData interface {
	DeleteForUser(ctx context.Context, tx pgx.Tx, userID int64) error
}

type Store struct {
	DB        *pgxpool.Pool
	Workouts  AccountData
	Exercises AccountData
}

// Use the same lock for both kinds of codes, login and deletion, even when
// there is no user or login code row yet. Always take it before the IP lock.
func lockEmail(ctx context.Context, tx pgx.Tx, email string) error {
	_, err := tx.Exec(ctx, "SELECT pg_advisory_xact_lock(1,hashtext($1))", email)
	return err
}

func lockSession(ctx context.Context, tx pgx.Tx, target domain.CodeTarget) (int64, error) {
	var userID int64
	err := tx.QueryRow(ctx, `
		SELECT s.user_id FROM identity.sessions s JOIN identity.users u ON u.id=s.user_id
		WHERE s.digest=$1 AND u.email=$2 AND s.expires_at>clock_timestamp()
		FOR UPDATE OF s`, target.SessionDigest, target.Email).Scan(&userID)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, domain.ErrUnauthorized
	}
	return userID, err
}

func purpose(target domain.CodeTarget) string {
	if target.IsDeletion() {
		return "deletion"
	}
	return "login"
}

func (s Store) ReserveRequest(ctx context.Context, target domain.CodeTarget, ip netip.Addr) (int64, error) {
	var id int64
	err := pgx.BeginFunc(ctx, s.DB, func(tx pgx.Tx) error {
		if err := lockEmail(ctx, tx, target.Email); err != nil {
			return err
		}
		if target.IsDeletion() {
			if _, err := lockSession(ctx, tx, target); err != nil {
				return err
			}
		}
		if _, err := tx.Exec(ctx, "SELECT pg_advisory_xact_lock(2,hashtext($1))", ip.String()); err != nil {
			return err
		}
		var waitSeconds int
		err := tx.QueryRow(ctx, `
            WITH by_email AS (
                SELECT requested_at FROM identity.code_requests
                WHERE email=$1 AND purpose=$7 AND requested_at > statement_timestamp() - $3::interval
                ORDER BY requested_at DESC
            ), by_ip AS (
                SELECT requested_at FROM identity.code_requests
                WHERE ip=$2 AND purpose=$7 AND requested_at > statement_timestamp() - $3::interval
                ORDER BY requested_at DESC
            )
            SELECT ceil(extract(epoch FROM greatest(
                (SELECT requested_at + $4::interval FROM by_email LIMIT 1),
                (SELECT requested_at + $3::interval FROM by_email OFFSET $5 LIMIT 1),
                (SELECT requested_at + $3::interval FROM by_ip OFFSET $6 LIMIT 1),
                statement_timestamp()
            ) - statement_timestamp()))::int`,
			target.Email, ip, domain.Window, domain.Cooldown, domain.EmailLimit-1, domain.IPLimit-1, purpose(target)).Scan(&waitSeconds)
		if err != nil {
			return err
		}
		if waitSeconds > 0 {
			return domain.RateLimit{RetryAfter: time.Duration(waitSeconds) * time.Second}
		}
		return tx.QueryRow(ctx, `
			INSERT INTO identity.code_requests (email,ip,purpose) VALUES ($1,$2,$3) RETURNING id`,
			target.Email, ip, purpose(target)).Scan(&id)
	})
	return id, err
}

func (s Store) ReplaceCode(ctx context.Context, target domain.CodeTarget, requestID int64, digest []byte) error {
	return pgx.BeginFunc(ctx, s.DB, func(tx pgx.Tx) error {
		if err := lockEmail(ctx, tx, target.Email); err != nil {
			return err
		}
		if target.IsDeletion() {
			if _, err := lockSession(ctx, tx, target); err != nil {
				return err
			}
		}
		// Deletion also removes reservations. A late SMTP response must never
		// resurrect a code, even after a new signup with the same address.
		var currentID int64
		err := tx.QueryRow(ctx, `
			SELECT id FROM identity.code_requests WHERE email=$1 AND purpose=$2
			ORDER BY requested_at DESC, id DESC LIMIT 1`, target.Email, purpose(target)).Scan(&currentID)
		if errors.Is(err, pgx.ErrNoRows) || (err == nil && currentID != requestID) {
			return errors.New("code request no longer current")
		}
		if err != nil {
			return err
		}
		if target.IsDeletion() {
			_, err = tx.Exec(ctx, `
				INSERT INTO identity.deletion_codes(session_digest,digest,attempts_left,expires_at)
				VALUES ($1,$2,$3,clock_timestamp()+$4::interval)
				ON CONFLICT (session_digest) DO UPDATE SET digest=excluded.digest,
					attempts_left=excluded.attempts_left, expires_at=excluded.expires_at`,
				target.SessionDigest, digest, domain.Attempts, domain.CodeTTL)
		} else {
			_, err = tx.Exec(ctx, `
				INSERT INTO identity.login_codes(email,digest,attempts_left,expires_at)
				VALUES ($1,$2,$3,clock_timestamp()+$4::interval)
				ON CONFLICT (email) DO UPDATE SET digest=excluded.digest,
					attempts_left=excluded.attempts_left, expires_at=excluded.expires_at`,
				target.Email, digest, domain.Attempts, domain.CodeTTL)
		}
		return err
	})
}

func (s Store) Redeem(ctx context.Context, email string, codeDigest, sessionDigest []byte) error {
	var accepted bool
	err := pgx.BeginFunc(ctx, s.DB, func(tx pgx.Tx) error {
		if err := lockEmail(ctx, tx, email); err != nil {
			return err
		}
		var stored []byte
		err := tx.QueryRow(ctx, `
            SELECT digest FROM identity.login_codes
            WHERE email=$1 AND attempts_left>0 AND expires_at>clock_timestamp()
            FOR UPDATE`, email).Scan(&stored)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return err
		}
		if !hmac.Equal(stored, codeDigest) {
			_, err = tx.Exec(ctx, "UPDATE identity.login_codes SET attempts_left=attempts_left-1 WHERE email=$1", email)
			return err
		}
		if _, err = tx.Exec(ctx, "DELETE FROM identity.login_codes WHERE email=$1", email); err != nil {
			return err
		}
		if _, err = tx.Exec(ctx, "INSERT INTO identity.users(email) VALUES ($1) ON CONFLICT (email) DO NOTHING", email); err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `
            INSERT INTO identity.sessions(digest,user_id,expires_at)
            SELECT $2,id,clock_timestamp()+$3::interval FROM identity.users WHERE email=$1`,
			email, sessionDigest, domain.SessionTTL)
		accepted = true
		return err
	})
	if err != nil {
		return err
	}
	if !accepted {
		return domain.ErrInvalidCode
	}
	return nil
}

func scanUser(row pgx.Row) (domain.User, error) {
	var user domain.User
	err := row.Scan(&user.ID, &user.Name, &user.Email)
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.User{}, domain.ErrUnauthorized
	}
	return user, err
}

func (s Store) SessionUser(ctx context.Context, digest []byte) (domain.User, error) {
	return scanUser(s.DB.QueryRow(ctx, `
		SELECT u.id, u.name, u.email
		FROM identity.sessions s JOIN identity.users u ON u.id=s.user_id
		WHERE s.digest=$1 AND s.expires_at>now()`, digest))
}

func (s Store) RevokeSession(ctx context.Context, digest []byte) error {
	result, err := s.DB.Exec(ctx, "DELETE FROM identity.sessions WHERE digest=$1 AND expires_at>now()", digest)
	if err != nil {
		return err
	}
	if result.RowsAffected() == 0 {
		return domain.ErrUnauthorized
	}
	return nil
}

func (s Store) UpdateName(ctx context.Context, userID int64, name *string) (domain.User, error) {
	return scanUser(s.DB.QueryRow(ctx, `
		UPDATE identity.users SET name=$2 WHERE id=$1
		RETURNING id, name, email`, userID, name))
}

func (s Store) Cleanup(ctx context.Context) error {
	_, err := s.DB.Exec(ctx, "DELETE FROM identity.code_requests WHERE requested_at <= now()-$1::interval", domain.Window)
	if err != nil {
		return err
	}
	_, err = s.DB.Exec(ctx, "DELETE FROM identity.login_codes WHERE expires_at<=now(); DELETE FROM identity.sessions WHERE expires_at<=now(); DELETE FROM identity.deletion_codes WHERE expires_at<=now()")
	return err
}
