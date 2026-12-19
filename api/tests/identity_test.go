package tests

import (
	"bytes"
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"net/netip"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/opusdvs/fitlix/api/internal/identity/adapters/postgres"
	"github.com/opusdvs/fitlix/api/internal/identity/application"
	"github.com/opusdvs/fitlix/api/internal/identity/domain"
)

type inbox struct {
	code         string
	deletionCode string
	err          error
}

func (m *inbox) SendCode(_ context.Context, _, code string, _ time.Duration) error {
	m.code = code
	return m.err
}

func (m *inbox) SendDeletionCode(_ context.Context, _, code string, _ time.Duration) error {
	m.deletionCode = code
	return m.err
}

// Run only in the disposable Compose project created by migrations.sh.
func TestIdentityPostgres(t *testing.T) {
	if os.Getenv("FITLIX_TEST_POSTGRES") != "1" {
		t.Skip("requires temporary database")
	}
	ctx := t.Context()
	db, err := pgxpool.New(ctx, "")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	exec := func(query string, args ...any) {
		t.Helper()
		if _, err := db.Exec(ctx, query, args...); err != nil {
			t.Fatal(err)
		}
	}
	count := func(query string, want int) {
		t.Helper()
		var got int
		if err := db.QueryRow(ctx, query).Scan(&got); err != nil || got != want {
			t.Fatalf("%s: got %d want %d, err=%v", query, got, want, err)
		}
	}
	mail := &inbox{}
	store := postgres.Store{DB: db}
	auth := application.Auth{Store: store, Mailer: mail, Key: bytes.Repeat([]byte{1}, 32)}
	ip := netip.MustParseAddr("192.0.2.1")
	const email = "athlete@example.com"
	send := func(email string) string {
		t.Helper()
		if err := auth.RequestCode(ctx, email, ip); err != nil {
			t.Fatal(err)
		}
		if !domain.ValidCode.MatchString(mail.code) {
			t.Fatal("invalid code format")
		}
		return mail.code
	}
	reject := func(email, code string) {
		t.Helper()
		if token, err := auth.Login(ctx, email, code); !errors.Is(err, domain.ErrInvalidCode) || token != "" {
			t.Fatalf("expected rejection, got %v", err)
		}
	}
	advance := func() {
		exec("UPDATE identity.code_requests SET requested_at=requested_at-interval '2 minutes'")
	}
	first := send(" Athlete@Example.com ")
	count("SELECT count(*) FROM identity.users", 0)
	var limit domain.RateLimit
	if err := auth.RequestCode(ctx, email, ip); !errors.As(err, &limit) || limit.RetryAfter <= 0 || limit.RetryAfter > time.Minute {
		t.Fatalf("cooldown: %v", err)
	}
	reject("wrong@example.com", first)
	advance()
	mail.err = errors.New("offline")
	if err := auth.RequestCode(ctx, email, ip); !errors.Is(err, mail.err) {
		t.Fatalf("mail failure: %v", err)
	}
	mail.err = nil

	// Exactly one request may redeem the code, even after a failed delivery.
	type result struct {
		token string
		err   error
	}
	results := make(chan result, 8)
	for range cap(results) {
		go func() { token, err := auth.Login(ctx, email, first); results <- result{token, err} }()
	}
	var token string
	for range cap(results) {
		r := <-results
		if r.err == nil && token == "" {
			token = r.token
		} else if !errors.Is(r.err, domain.ErrInvalidCode) {
			t.Errorf("concurrent login: %v", r.err)
		}
	}
	session, err := auth.Session(ctx, token)
	id := session.User.ID
	if err != nil || id < 1 || session.User.Email != email || session.User.Name != nil {
		t.Fatalf("first login: %v", err)
	}
	name := "  Мария  "
	if user, err := auth.UpdateProfile(ctx, token, session.CSRFToken, &name); err != nil ||
		user.Name == nil || *user.Name != "Мария" || user.Email != email {
		t.Fatalf("save profile: %v", err)
	}
	reject(email, first)
	count("SELECT count(*) FROM identity.sessions", 1)
	// The first login creates the user and the session in the same transaction.
	count(`SELECT count(*) FROM identity.sessions s JOIN identity.users u ON u.id=s.user_id
		WHERE s.expires_at - interval '720 hours' BETWEEN u.created_at AND now()`, 1)

	// Replace a still-valid code. A random six-digit value can repeat.
	advance()
	previous := send(email)
	advance()
	second := send(email)
	if second == previous {
		advance()
		second = send(email)
	}
	reject(email, previous)
	next, err := auth.Login(ctx, "ATHLETE@example.com", second)
	if err != nil || next == token {
		t.Fatalf("second login: %v", err)
	}
	secondSession, err := auth.Session(ctx, next)
	if err != nil || secondSession.User.ID != id || secondSession.User.Name == nil || *secondSession.User.Name != "Мария" {
		t.Fatal("profile missing on second device")
	}
	if _, err := auth.UpdateProfile(ctx, next, session.CSRFToken, nil); !errors.Is(err, domain.ErrForbidden) {
		t.Fatal("accepted CSRF token from another session")
	}
	count("SELECT count(*) FROM identity.users", 1)
	count("SELECT count(*) FROM identity.sessions", 2)

	// Using the first device near expiry must not extend its session.
	digest := sha256.Sum256([]byte(token))
	var deadline, after time.Time
	if err := db.QueryRow(ctx, "UPDATE identity.sessions SET expires_at=now()+interval '1 hour' WHERE digest=$1 RETURNING expires_at", digest[:]).Scan(&deadline); err != nil {
		t.Fatal(err)
	}
	if got, err := auth.Session(ctx, token); err != nil || got.User.ID != id || got.CSRFToken != session.CSRFToken {
		t.Fatal("first session lost after second login")
	}
	name = "Мария Иванова"
	if _, err := auth.UpdateProfile(ctx, token, session.CSRFToken, &name); err != nil {
		t.Fatal(err)
	}
	if err := db.QueryRow(ctx, "SELECT expires_at FROM identity.sessions WHERE digest=$1", digest[:]).Scan(&after); err != nil {
		t.Fatal(err)
	}
	if !after.Equal(deadline) {
		t.Fatal("session check changed the expiry")
	}
	exec("UPDATE identity.sessions SET expires_at=now() WHERE digest=$1", digest[:])
	if _, err := auth.Session(ctx, token); !errors.Is(err, domain.ErrUnauthorized) {
		t.Fatal("expired session accepted")
	}
	if _, err := auth.UpdateProfile(ctx, token, session.CSRFToken, nil); !errors.Is(err, domain.ErrUnauthorized) {
		t.Fatal("expired session could update profile")
	}
	if err := auth.Logout(ctx, token, session.CSRFToken); !errors.Is(err, domain.ErrUnauthorized) {
		t.Fatal("expired session accepted on logout")
	}

	const other = "other@example.com"
	code := send(other)
	bad := "000000"
	if code == bad {
		bad = "123456"
	}
	for range domain.Attempts {
		reject(other, bad)
	}
	reject(other, code)
	count("SELECT count(*) FROM identity.users", 1)
	advance()
	code = send(other)
	exec("UPDATE identity.login_codes SET expires_at=now()")
	reject(other, code)
	if err := store.Cleanup(ctx); err != nil {
		t.Fatal(err)
	}
	count("SELECT count(*) FROM identity.login_codes", 0)
	count("SELECT count(*) FROM identity.sessions", 1)
	if got, err := auth.Session(ctx, next); err != nil || got.User.ID != id {
		t.Fatal("expiring the first session invalidated the second")
	}

	// A session insert failure must roll back both account creation and redemption.
	code = send("rollback@example.com")
	var stored []byte
	if err := db.QueryRow(ctx, "SELECT digest FROM identity.login_codes WHERE email='rollback@example.com'").Scan(&stored); err != nil {
		t.Fatal(err)
	}
	if err := store.Redeem(ctx, "rollback@example.com", stored, []byte{1}); err == nil {
		t.Fatal("expected constraint failure")
	}
	count("SELECT count(*) FROM identity.users", 1)
	otherToken, err := auth.Login(ctx, "rollback@example.com", code)
	if err != nil {
		t.Fatal(err)
	}
	otherSession, err := auth.Session(ctx, otherToken)
	if err != nil || otherSession.User.Name != nil || otherSession.User.Email != "rollback@example.com" {
		t.Fatal("new user received another profile")
	}
	otherName := "Михаил"
	if _, err := auth.UpdateProfile(ctx, otherToken, otherSession.CSRFToken, &otherName); err != nil {
		t.Fatal(err)
	}
	if got, err := auth.Session(ctx, next); err != nil || got.User.Name == nil || *got.User.Name != name {
		t.Fatal("another user modified profile")
	}
	empty := "  "
	if user, err := auth.UpdateProfile(ctx, next, secondSession.CSRFToken, &empty); err != nil || user.Name != nil {
		t.Fatalf("clear profile name: %v", err)
	}
	count(`SELECT count(*) FROM identity.users WHERE email='athlete@example.com' AND name IS NULL`, 1)
	count(`SELECT count(*) FROM identity.users WHERE email='rollback@example.com' AND name='Михаил'`, 1)

	advance()
	device, err := auth.Login(ctx, otherSession.User.Email, send(otherSession.User.Email))
	if err != nil {
		t.Fatal(err)
	}
	if err := auth.Logout(ctx, device, otherSession.CSRFToken); !errors.Is(err, domain.ErrForbidden) {
		t.Fatal("accepted logout with another session's CSRF token")
	}
	if err := auth.Logout(ctx, otherToken, otherSession.CSRFToken); err != nil {
		t.Fatal(err)
	}
	count("SELECT count(*) FROM identity.sessions", 2)
	if _, err := auth.Session(ctx, otherToken); !errors.Is(err, domain.ErrUnauthorized) {
		t.Fatal("accepted a revoked session")
	}
	if got, err := auth.Session(ctx, device); err != nil || got.User.ID != otherSession.User.ID ||
		got.User.Name == nil || *got.User.Name != otherName {
		t.Fatal("logout affected the other device or saved profile")
	}
	if got, err := auth.Session(ctx, next); err != nil || got.User.ID != id {
		t.Fatal("logout affected another account")
	}

	reserve := func(email string, ip netip.Addr) error {
		_, err := store.ReserveRequest(ctx, domain.CodeTarget{Email: email}, ip)
		return err
	}
	for range domain.EmailLimit {
		advance()
		if err := reserve("limit@example.com", ip); err != nil {
			t.Fatal(err)
		}
	}
	advance()
	if err := reserve("limit@example.com", ip); !errors.As(err, &limit) || limit.RetryAfter <= time.Minute {
		t.Fatalf("hourly email limit: %v", err)
	}

	checkConcurrent := func(want int, request func(int) error) {
		t.Helper()
		requests := make(chan error, want+5)
		for i := range cap(requests) {
			go func() { requests <- request(i) }()
		}
		accepted := 0
		for range cap(requests) {
			if err := <-requests; err == nil {
				accepted++
			} else if !errors.As(err, &limit) {
				t.Error(err)
			}
		}
		if accepted != want {
			t.Fatalf("accepted %d concurrent requests, want %d", accepted, want)
		}
	}
	checkConcurrent(1, func(i int) error {
		return reserve("race@example.com", netip.AddrFrom4([4]byte{192, 0, 2, byte(i + 10)}))
	})
	ip = netip.MustParseAddr("2001:db8::1")
	checkConcurrent(domain.IPLimit, func(i int) error {
		return reserve(fmt.Sprintf("user%d@example.com", i), ip)
	})
	exec("UPDATE identity.code_requests SET requested_at=now()-interval '61 minutes'")
	if err := store.Cleanup(ctx); err != nil {
		t.Fatal(err)
	}
	count("SELECT count(*) FROM identity.code_requests", 0)
}
