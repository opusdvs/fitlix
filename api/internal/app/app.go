// Package app connects the modules of the Go API.
package app

import (
	"context"
	"net/http"

	"github.com/jackc/pgx/v5/pgxpool"
	exercisehttp "github.com/opusdvs/fitlix/api/internal/exercises/adapters/http"
	exerciseapp "github.com/opusdvs/fitlix/api/internal/exercises/application"
	authhttp "github.com/opusdvs/fitlix/api/internal/identity/adapters/http"
	"github.com/opusdvs/fitlix/api/internal/identity/adapters/postgres"
	identityapp "github.com/opusdvs/fitlix/api/internal/identity/application"
	httpapi "github.com/opusdvs/fitlix/api/internal/platform/http"
	workouthttp "github.com/opusdvs/fitlix/api/internal/workouts/adapters/http"
	workoutapp "github.com/opusdvs/fitlix/api/internal/workouts/application"
)

type Modules struct {
	Auth     identityapp.Auth
	Catalog  exerciseapp.Catalog
	Workouts workoutapp.Workouts
	Cleanup  func(context.Context) error
	ping     func(context.Context) error
}

func New(db *pgxpool.Pool, mailer identityapp.Mailer, key []byte) Modules {
	store := postgres.Store{DB: db}
	return Modules{
		Auth:     newAuth(store, mailer, key),
		Catalog:  newCatalog(db),
		Workouts: newWorkouts(db),
		Cleanup:  store.Cleanup,
		ping:     db.Ping,
	}
}

func (m Modules) Handler(origin string) http.Handler {
	mux := httpapi.NewHandler(m.ping)
	auth := authhttp.Handler{Origin: origin, Auth: m.Auth}
	auth.Register(mux)

	private := auth.SessionRoutes(mux)
	exercisehttp.Handler{Catalog: m.Catalog}.Register(private)
	workouthttp.Handler{Workouts: m.Workouts}.Register(private)
	return mux
}
