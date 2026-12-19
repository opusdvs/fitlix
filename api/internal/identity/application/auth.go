package application

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"fmt"
	"math/big"
	"net/netip"
	"time"

	"github.com/opusdvs/fitlix/api/internal/identity/domain"
)

type Store interface {
	ReserveRequest(context.Context, domain.CodeTarget, netip.Addr) (int64, error)
	ReplaceCode(ctx context.Context, target domain.CodeTarget, requestID int64, digest []byte) error
	DeleteAccount(ctx context.Context, target domain.CodeTarget, codeDigest []byte) error
	// Redeem commits failed attempts as well as successful logins.
	Redeem(ctx context.Context, email string, codeDigest, sessionDigest []byte) error
	SessionUser(context.Context, []byte) (domain.User, error)
	RevokeSession(ctx context.Context, digest []byte) error
	UpdateName(ctx context.Context, userID int64, name *string) (domain.User, error)
}

type Mailer interface {
	SendCode(ctx context.Context, email, code string, ttl time.Duration) error
	SendDeletionCode(ctx context.Context, email, code string, ttl time.Duration) error
}

type Auth struct {
	Store  Store
	Mailer Mailer
	Key    []byte
}

func (a Auth) digest(target domain.CodeTarget, code string) []byte {
	mac := hmac.New(sha256.New, a.Key)
	if target.IsDeletion() {
		mac.Write([]byte("fitlix.delete.v1\x00"))
		mac.Write(target.SessionDigest)
	}
	mac.Write([]byte(target.Email + "\x00" + code))
	return mac.Sum(nil)
}

func (a Auth) RequestCode(ctx context.Context, input string, ip netip.Addr) error {
	email, err := domain.NormalizeEmail(input)
	if err != nil {
		return err
	}
	return a.sendCode(ctx, domain.CodeTarget{Email: email}, ip)
}

func (a Auth) sendCode(ctx context.Context, target domain.CodeTarget, ip netip.Addr) error {
	id, err := a.Store.ReserveRequest(ctx, target, ip)
	if err != nil {
		return err
	}

	n, err := rand.Int(rand.Reader, big.NewInt(1000000))
	if err != nil {
		return err
	}
	code := fmt.Sprintf("%06d", n)
	// Keep SMTP outside the transaction. Only replace a previous code after acceptance.
	send := a.Mailer.SendCode
	if target.IsDeletion() {
		send = a.Mailer.SendDeletionCode
	}
	if err = send(ctx, target.Email, code, domain.CodeTTL); err != nil {
		return err
	}
	return a.Store.ReplaceCode(ctx, target, id, a.digest(target, code))
}

func (a Auth) Login(ctx context.Context, input, code string) (string, error) {
	email, err := domain.NormalizeEmail(input)
	if err != nil || !domain.ValidCode.MatchString(code) {
		return "", domain.ErrInvalidRequest
	}
	token := rand.Text()
	digest := sha256.Sum256([]byte(token))
	if err = a.Store.Redeem(ctx, email, a.digest(domain.CodeTarget{Email: email}, code), digest[:]); err != nil {
		return "", err
	}
	return token, nil
}

type Session struct {
	User      domain.User
	CSRFToken string
}

func (a Auth) Session(ctx context.Context, token string) (Session, error) {
	if token == "" {
		return Session{}, domain.ErrUnauthorized
	}
	digest := sha256.Sum256([]byte(token))
	user, err := a.Store.SessionUser(ctx, digest[:])
	if err != nil {
		return Session{}, err
	}
	// This prefix cannot be a login email. Bind the token to one session, even
	// when the same user signs in on multiple devices.
	mac := hmac.New(sha256.New, a.Key)
	mac.Write([]byte("fitlix.csrf.v1\x00" + token))
	return Session{User: user, CSRFToken: base64.RawURLEncoding.EncodeToString(mac.Sum(nil))}, nil
}

func (a Auth) authorizeChange(ctx context.Context, token, csrf string) (domain.User, error) {
	session, err := a.Session(ctx, token)
	if err != nil {
		return domain.User{}, err
	}
	if !hmac.Equal([]byte(csrf), []byte(session.CSRFToken)) {
		return domain.User{}, domain.ErrForbidden
	}
	return session.User, nil
}

func (a Auth) Logout(ctx context.Context, token, csrf string) error {
	if _, err := a.authorizeChange(ctx, token, csrf); err != nil {
		return err
	}
	digest := sha256.Sum256([]byte(token))
	return a.Store.RevokeSession(ctx, digest[:])
}

func (a Auth) UpdateProfile(ctx context.Context, token, csrf string, input *string) (domain.User, error) {
	user, err := a.authorizeChange(ctx, token, csrf)
	if err != nil {
		return domain.User{}, err
	}
	name, err := domain.NormalizeName(input)
	if err != nil {
		return domain.User{}, err
	}
	return a.Store.UpdateName(ctx, user.ID, name)
}

func (a Auth) deletionTarget(ctx context.Context, token, csrf string) (domain.CodeTarget, error) {
	user, err := a.authorizeChange(ctx, token, csrf)
	if err != nil {
		return domain.CodeTarget{}, err
	}
	digest := sha256.Sum256([]byte(token))
	return domain.CodeTarget{Email: user.Email, SessionDigest: digest[:]}, nil
}

func (a Auth) RequestDeletionCode(ctx context.Context, token, csrf string, ip netip.Addr) error {
	target, err := a.deletionTarget(ctx, token, csrf)
	if err != nil {
		return err
	}
	return a.sendCode(ctx, target, ip)
}

func (a Auth) DeleteAccount(ctx context.Context, token, csrf, code string) error {
	target, err := a.deletionTarget(ctx, token, csrf)
	if err != nil {
		return err
	}
	if !domain.ValidCode.MatchString(code) {
		return domain.ErrInvalidRequest
	}
	return a.Store.DeleteAccount(ctx, target, a.digest(target, code))
}
