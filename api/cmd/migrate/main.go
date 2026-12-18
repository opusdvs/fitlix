package main

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"os"
	"time"

	"github.com/jackc/pgx/v5/pgconn"
	_ "github.com/jackc/pgx/v5/stdlib"
	"github.com/opusdvs/fitlix/api/migrations"
	"github.com/pressly/goose/v3"
	"github.com/pressly/goose/v3/lock"
)

func main() {
	if len(os.Args) != 2 || (os.Args[1] != "up" && os.Args[1] != "status") {
		fmt.Fprintln(os.Stderr, "usage: fitlix-migrate up|status")
		os.Exit(2)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	err := run(ctx, os.Args[1])
	cancel()
	if err != nil {
		fmt.Fprintln(os.Stderr, diagnostic(err))
		os.Exit(1)
	}
}

func run(ctx context.Context, command string) error {
	db, err := sql.Open("pgx", "")
	if err != nil {
		return err
	}
	defer db.Close()

	// Default privileges apply to objects created by this role only.
	var user string
	if err := db.QueryRowContext(ctx, "SELECT current_user").Scan(&user); err != nil {
		return err
	}
	if user != "fitlix_migrator" {
		return errWrongRole
	}
	locker, err := lock.NewPostgresSessionLocker()
	if err != nil {
		return err
	}
	provider, err := goose.NewProvider(goose.DialectPostgres, db, migrations.Files,
		goose.WithTableName("migrations.goose_db_version"),
		goose.WithSessionLocker(locker))
	if err != nil {
		return err
	}

	if command == "status" {
		statuses, err := provider.Status(ctx)
		if err != nil {
			return err
		}
		for _, s := range statuses {
			fmt.Println(s.State, s.Source.Path)
		}
		return nil
	}

	results, err := provider.Up(ctx)
	if err != nil {
		return err
	}
	for _, result := range results {
		fmt.Println(result)
	}
	if len(results) == 0 {
		fmt.Println("No pending migrations")
	}
	return nil
}

var errWrongRole = errors.New("expected PostgreSQL role fitlix_migrator")

// Connection errors can contain credentials. SQL errors can include the full query.
func diagnostic(err error) string {
	message := "fitlix-migrate: "
	var partial *goose.PartialError
	if errors.As(err, &partial) {
		message += partial.Failed.Source.Path + ": "
	}
	var pgErr *pgconn.PgError
	switch {
	case errors.Is(err, errWrongRole):
		return message + errWrongRole.Error()
	case errors.Is(err, context.DeadlineExceeded):
		return message + "timeout"
	case errors.As(err, &pgErr):
		return message + "PostgreSQL error (SQLSTATE " + pgErr.Code + ")"
	default:
		return message + "check PostgreSQL connection, version history and SQL migration files"
	}
}
