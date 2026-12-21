package tests

import (
	"bytes"
	"crypto/sha256"
	"errors"
	"net/netip"
	"os"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
	exercisepg "github.com/opusdvs/fitlix/api/internal/exercises/adapters/postgres"
	"github.com/opusdvs/fitlix/api/internal/identity/adapters/postgres"
	"github.com/opusdvs/fitlix/api/internal/identity/application"
	"github.com/opusdvs/fitlix/api/internal/identity/domain"
	workoutpg "github.com/opusdvs/fitlix/api/internal/workouts/adapters/postgres"
)

func wrongCode(code string) string {
	if code == "000000" {
		return "000001"
	}
	return "000000"
}

func TestAccountDeletionPostgres(t *testing.T) {
	if os.Getenv("FITLIX_TEST_POSTGRES") != "1" {
		t.Skip("requires temporary database")
	}
	ctx := t.Context()
	db, err := pgxpool.New(ctx, "")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	store := postgres.Store{DB: db, Exercises: exercisepg.Catalog{DB: db}, Workouts: workoutpg.Store{DB: db}}
	mail := &inbox{}
	auth := application.Auth{Store: store, Mailer: mail, Key: bytes.Repeat([]byte{1}, 32)}
	ip := netip.MustParseAddr("192.0.2.88")
	const email = "delete@example.com"
	const other = "survivor@example.com"
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := db.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	defer exec("DELETE FROM identity.users WHERE email IN ($1,$2)", email, other)
	defer exec("DELETE FROM identity.code_requests WHERE email IN ($1,$2)", email, other)
	defer exec("DELETE FROM identity.login_codes WHERE email IN ($1,$2)", email, other)
	count := func(sql string, arg any, want int) {
		t.Helper()
		var got int
		if err := db.QueryRow(ctx, sql, arg).Scan(&got); err != nil || got != want {
			t.Fatalf("%s: got %d want %d, err=%v", sql, got, want, err)
		}
	}
	advance := func() {
		exec("UPDATE identity.code_requests SET requested_at=requested_at-interval '2 minutes' WHERE email=$1", email)
	}
	login := func(address string) (string, application.Session) {
		t.Helper()
		if err := auth.RequestCode(ctx, address, ip); err != nil {
			t.Fatal(err)
		}
		token, err := auth.Login(ctx, address, mail.code)
		if err != nil {
			t.Fatal(err)
		}
		session, err := auth.Session(ctx, token)
		if err != nil {
			t.Fatal(err)
		}
		return token, session
	}
	token, session := login(email)
	id, csrf := session.User.ID, session.CSRFToken
	name := "Мария"
	if _, err := auth.UpdateProfile(ctx, token, csrf, &name); err != nil {
		t.Fatal(err)
	}
	advance()
	device, second := login(email)
	survivor, unrelated := login(other)
	if err := auth.RequestDeletionCode(ctx, survivor, unrelated.CSRFToken, ip); err != nil {
		t.Fatal(err)
	}

	send := func() string {
		t.Helper()
		if err := auth.RequestDeletionCode(ctx, token, csrf, ip); err != nil {
			t.Fatal(err)
		}
		return mail.deletionCode
	}
	reject := func(code string) {
		t.Helper()
		if err := auth.DeleteAccount(ctx, token, csrf, code); !errors.Is(err, domain.ErrInvalidCode) {
			t.Fatalf("expected invalid deletion code, got %v", err)
		}
	}
	// The login cooldown is still active, but the first deletion request works.
	if err := auth.RequestDeletionCode(ctx, token, second.CSRFToken, ip); !errors.Is(err, domain.ErrForbidden) {
		t.Fatal("accepted another session's CSRF token")
	}
	code := send()
	if _, err := auth.Login(ctx, email, code); !errors.Is(err, domain.ErrInvalidCode) {
		t.Fatal("accepted a deletion code for login")
	}
	var limit domain.RateLimit
	if err := auth.RequestDeletionCode(ctx, device, second.CSRFToken, ip); !errors.As(err, &limit) {
		t.Fatal("deletion cooldown bypassed by another session")
	}
	if err := auth.DeleteAccount(ctx, device, second.CSRFToken, code); !errors.Is(err, domain.ErrInvalidCode) {
		t.Fatal("accepted another session's code")
	}
	for range domain.Attempts {
		reject(wrongCode(code))
	}
	reject(code)

	advance()
	code = send()
	digest := sha256.Sum256([]byte(token))
	exec("UPDATE identity.deletion_codes SET expires_at=now() WHERE session_digest=$1", digest[:])
	reject(code)
	if err := store.Cleanup(ctx); err != nil {
		t.Fatal(err)
	}
	count("SELECT count(*) FROM identity.deletion_codes WHERE session_digest=$1", digest[:], 0)
	advance()
	before := send()
	advance()
	code = send()
	if before != code {
		reject(before)
	}
	advance()
	mail.err = errors.New("offline")
	if err := auth.RequestDeletionCode(ctx, token, csrf, ip); !errors.Is(err, mail.err) {
		t.Fatal("expected delivery failure")
	}
	mail.err = nil
	advance()
	if err := auth.RequestDeletionCode(ctx, token, csrf, ip); !errors.As(err, &limit) {
		t.Fatal("missing hourly deletion limit")
	}
	if err := auth.RequestCode(ctx, email, ip); err != nil {
		t.Fatal(err)
	}
	loginCode := mail.code
	if loginCode != code {
		reject(loginCode)
	}
	advance()
	target := domain.CodeTarget{Email: email}
	pending, err := store.ReserveRequest(ctx, target, ip)
	if err != nil {
		t.Fatal(err)
	}

	exec("INSERT INTO exercises.personal_exercises(owner_id, name, type) VALUES ($1,'Спринт','cardio')", id)
	exec("UPDATE exercises.personal_exercises SET archived_at=now() WHERE owner_id=$1", id)
	exec("INSERT INTO workouts.workouts(owner_id, workout_date, started_at, utc_offset_minutes) VALUES ($1, current_date, now(), 0)", id)
	const setID = "20000000-0000-4000-8000-000000000022"
	exec(`INSERT INTO workouts.workout_exercises(workout_id, id, exercise_id, position)
          SELECT id, gen_random_uuid(), 1, 1 FROM workouts.workouts WHERE owner_id=$1`, id)
	exec(`INSERT INTO workouts.workout_sets(workout_id, block_id, id, position, reps)
          SELECT b.workout_id, b.id, $2, 1, 10 FROM workouts.workout_exercises b
          JOIN workouts.workouts w ON w.id=b.workout_id WHERE w.owner_id=$1`, id, setID)
	// Fail the last statement of the transaction, then retry with the same code.
	exec("INSERT INTO identity.deletion_blocker VALUES ($1)", id)
	if err := auth.DeleteAccount(ctx, token, csrf, code); err == nil || errors.Is(err, domain.ErrInvalidCode) {
		t.Fatalf("expected a foreign key violation, got %v", err)
	}
	count("SELECT count(*) FROM identity.sessions WHERE user_id=$1", id, 2)
	count("SELECT count(*) FROM exercises.personal_exercises WHERE owner_id=$1", id, 1)
	count("SELECT count(*) FROM workouts.workouts WHERE owner_id=$1", id, 1)
	count("SELECT count(*) FROM workouts.workout_sets WHERE id=$1", setID, 1)
	count("SELECT count(*) FROM identity.login_codes WHERE email=$1", email, 1)
	count("SELECT count(*) FROM identity.code_requests WHERE email=$1", email, 9)
	exec("DELETE FROM identity.deletion_blocker WHERE user_id=$1", id)

	results := make(chan error, 6)
	for range cap(results) {
		go func() { results <- auth.DeleteAccount(ctx, token, csrf, code) }()
	}
	deleted := 0
	for range cap(results) {
		if err := <-results; err == nil {
			deleted++
		} else if !errors.Is(err, domain.ErrUnauthorized) {
			t.Errorf("concurrent confirmation: %v", err)
		}
	}
	if deleted != 1 {
		t.Fatalf("deleted account %d times", deleted)
	}
	count("SELECT count(*) FROM identity.users WHERE id=$1", id, 0)
	count("SELECT count(*) FROM exercises.personal_exercises WHERE owner_id=$1", id, 0)
	count("SELECT count(*) FROM workouts.workouts WHERE owner_id=$1", id, 0)
	count("SELECT count(*) FROM workouts.workout_sets WHERE id=$1", setID, 0)
	count("SELECT count(*) FROM identity.sessions WHERE user_id=$1", id, 0)
	count("SELECT count(*) FROM identity.deletion_codes WHERE session_digest=$1", digest[:], 0)
	count("SELECT count(*) FROM identity.code_requests WHERE email=$1", email, 0)
	count("SELECT count(*) FROM identity.login_codes WHERE email=$1", email, 0)
	if _, err := auth.Login(ctx, email, loginCode); !errors.Is(err, domain.ErrInvalidCode) {
		t.Fatal("login code survived deletion")
	}
	if _, err := auth.Session(ctx, device); !errors.Is(err, domain.ErrUnauthorized) {
		t.Fatal("second device is still signed in")
	}
	if got, err := auth.Session(ctx, survivor); err != nil || got.User.ID != unrelated.User.ID {
		t.Fatal("unrelated account lost its session")
	}
	otherDigest := sha256.Sum256([]byte(survivor))
	count("SELECT count(*) FROM identity.deletion_codes WHERE session_digest=$1", otherDigest[:], 1)
	count("SELECT count(*) FROM identity.code_requests WHERE email=$1", other, 2)

	_, fresh := login(email)
	if fresh.User.ID == id || fresh.User.Name != nil {
		t.Fatal("registration restored deleted profile")
	}
	if err := store.ReplaceCode(ctx, target, pending, make([]byte, 32)); err == nil {
		t.Fatal("late SMTP response restored an old login code")
	}
	count("SELECT count(*) FROM identity.login_codes WHERE email=$1", email, 0)
}
