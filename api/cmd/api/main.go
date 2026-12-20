package main

import (
	"context"
	"encoding/hex"
	"log"
	"net/http"
	"net/url"
	"os"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	exercisehttp "github.com/opusdvs/fitlix/api/internal/exercises/adapters/http"
	exercisepg "github.com/opusdvs/fitlix/api/internal/exercises/adapters/postgres"
	exerciseapp "github.com/opusdvs/fitlix/api/internal/exercises/application"
	authhttp "github.com/opusdvs/fitlix/api/internal/identity/adapters/http"
	"github.com/opusdvs/fitlix/api/internal/identity/adapters/postgres"
	"github.com/opusdvs/fitlix/api/internal/identity/application"
	httpapi "github.com/opusdvs/fitlix/api/internal/platform/http"
	"github.com/opusdvs/fitlix/api/internal/platform/mail"
	workouthttp "github.com/opusdvs/fitlix/api/internal/workouts/adapters/http"
	workoutpg "github.com/opusdvs/fitlix/api/internal/workouts/adapters/postgres"
	workoutapp "github.com/opusdvs/fitlix/api/internal/workouts/application"
)

func main() {
	// pgx reads the standard PG* connection settings from the environment.
	db, err := pgxpool.New(context.Background(), "")
	if err != nil {
		log.Fatal("invalid PostgreSQL configuration")
	}
	defer db.Close()

	origin := os.Getenv("FITLIX_ORIGIN")
	u, err := url.Parse(origin)
	if err != nil || u.Hostname() == "" || origin != "https://"+u.Host {
		log.Fatal("invalid FITLIX_ORIGIN")
	}
	key, err := hex.DecodeString(os.Getenv("FITLIX_CODE_KEY"))
	if err != nil || len(key) != 32 {
		log.Fatal("invalid FITLIX_CODE_KEY")
	}
	var sender mail.SMTP
	switch os.Getenv("FITLIX_MAIL_MODE") {
	case "capture":
		sender = mail.Mailpit()
	case "smtp":
		sender, err = mail.NewSMTP(os.Getenv("SMTP_HOST"), os.Getenv("SMTP_PORT"), os.Getenv("SMTP_USER"), os.Getenv("SMTP_PASSWORD"), os.Getenv("SMTP_FROM"))
		if err != nil {
			log.Fatal(err)
		}
	default:
		log.Fatal("invalid FITLIX_MAIL_MODE")
	}
	catalogStore := exercisepg.Catalog{DB: db}
	workoutStore := workoutpg.Store{DB: db}
	store := postgres.Store{DB: db, Exercises: catalogStore, Workouts: workoutStore}
	mux := httpapi.NewHandler(db.Ping)
	auth := authhttp.Handler{Origin: origin, Auth: application.Auth{Store: store, Mailer: sender, Key: key}}
	auth.Register(mux)
	exercises := exercisehttp.Handler{Catalog: exerciseapp.Catalog{Store: catalogStore}}
	mux.HandleFunc("GET /api/v1/exercises", auth.RequireSession(exercises.List))
	mux.HandleFunc("POST /api/v1/exercises", auth.RequireSession(exercises.Create))
	mux.HandleFunc("PUT /api/v1/exercises/{id}", auth.RequireSession(exercises.Update))
	mux.HandleFunc("DELETE /api/v1/exercises/{id}", auth.RequireSession(exercises.Delete))
	workouts := workouthttp.Handler{Workouts: workoutapp.Workouts{Store: workoutStore}}
	mux.HandleFunc("POST /api/v1/workouts", auth.RequireSession(workouts.Start))
	mux.HandleFunc("GET /api/v1/workouts/calendar", auth.RequireSession(workouts.Calendar))
	mux.HandleFunc("GET /api/v1/workouts/active", auth.RequireSession(workouts.Active))
	go cleanup(store)
	server := &http.Server{
		Addr:              ":8080",
		Handler:           mux,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       10 * time.Second,
		WriteTimeout:      15 * time.Second,
	}
	log.Printf("Fitlix API listening on %s", server.Addr)
	log.Fatal(server.ListenAndServe())
}

func cleanup(store postgres.Store) {
	ticker := time.NewTicker(15 * time.Minute)
	defer ticker.Stop()
	for {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		if err := store.Cleanup(ctx); err != nil {
			log.Print("identity cleanup failed")
		}
		cancel()
		<-ticker.C
	}
}
