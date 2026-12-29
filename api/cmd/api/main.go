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
	workoutStore := workoutpg.Store{DB: db, Catalog: exercisepg.WorkoutCatalog{}}
	catalogStore := exercisepg.Catalog{DB: db, Workouts: workoutStore}
	store := postgres.Store{DB: db, Exercises: catalogStore, Workouts: workoutStore}
	mux := httpapi.NewHandler(db.Ping)
	auth := authhttp.Handler{Origin: origin, Auth: application.Auth{Store: store, Mailer: sender, Key: key}}
	auth.Register(mux)
	exercises := exercisehttp.Handler{Catalog: exerciseapp.Catalog{Store: catalogStore}}
	mux.HandleFunc("GET /api/v1/exercises", auth.RequireSession(exercises.List))
	mux.HandleFunc("POST /api/v1/exercises", auth.RequireSession(exercises.Create))
	mux.HandleFunc("PUT /api/v1/exercises/{id}", auth.RequireSession(exercises.Update))
	mux.HandleFunc("DELETE /api/v1/exercises/{id}", auth.RequireSession(exercises.Archive))
	mux.HandleFunc("PUT /api/v1/exercises/{id}/archive", auth.RequireSession(exercises.Archive))
	mux.HandleFunc("PUT /api/v1/exercises/{id}/favorite", auth.RequireSession(exercises.SetFavorite))
	mux.HandleFunc("PUT /api/v1/exercises/{id}/note", auth.RequireSession(exercises.ChangeNote))
	mux.HandleFunc("DELETE /api/v1/exercises/{id}/note", auth.RequireSession(exercises.ChangeNote))
	workouts := workouthttp.Handler{Workouts: workoutapp.Workouts{Store: workoutStore}}
	mux.HandleFunc("GET /api/v1/exercises/{id}/history", auth.RequireSession(workouts.ExerciseHistory))
	mux.HandleFunc("POST /api/v1/workouts", auth.RequireSession(workouts.Start))
	mux.HandleFunc("POST /api/v1/workouts/plans", auth.RequireSession(workouts.CreatePlan))
	mux.HandleFunc("POST /api/v1/workouts/{id}/plan/start", auth.RequireSession(workouts.StartPlan))
	mux.HandleFunc("POST /api/v1/workouts/{id}/repeat", auth.RequireSession(workouts.Repeat))
	mux.HandleFunc("GET /api/v1/workouts/{id}/plan", auth.RequireSession(workouts.Plan))
	mux.HandleFunc("GET /api/v1/workouts/{id}/plan-copy", auth.RequireSession(workouts.PlanCopy))
	mux.HandleFunc("PUT /api/v1/workouts/{id}/plan", auth.RequireSession(workouts.UpdatePlan))
	mux.HandleFunc("DELETE /api/v1/workouts/{id}/plan", auth.RequireSession(workouts.DeletePlan))
	mux.HandleFunc("GET /api/v1/workouts/overview", auth.RequireSession(workouts.Overview))
	mux.HandleFunc("GET /api/v1/workouts/calendar", auth.RequireSession(workouts.Calendar))
	mux.HandleFunc("GET /api/v1/workouts/active", auth.RequireSession(workouts.Active))
	mux.HandleFunc("GET /api/v1/workouts/{id}/summary", auth.RequireSession(workouts.Summary))
	mux.HandleFunc("PUT /api/v1/workouts/{id}/summary", auth.RequireSession(workouts.UpdateSummary))
	mux.HandleFunc("DELETE /api/v1/workouts/{id}/summary", auth.RequireSession(workouts.DeleteSummary))
	mux.HandleFunc("PUT /api/v1/workouts/{id}/exercises", auth.RequireSession(workouts.UpdateExercises))
	mux.HandleFunc("PUT /api/v1/workouts/{id}/details", auth.RequireSession(workouts.UpdateDetails))
	mux.HandleFunc("PUT /api/v1/workouts/{id}/completion", auth.RequireSession(workouts.Complete))
	mux.HandleFunc("PUT /api/v1/workouts/{id}/cancellation", auth.RequireSession(workouts.Cancel))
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
