package app

import (
	"github.com/jackc/pgx/v5"
	exercisepg "github.com/opusdvs/fitlix/api/internal/exercises/adapters/postgres"
	"github.com/opusdvs/fitlix/api/internal/identity/adapters/postgres"
	"github.com/opusdvs/fitlix/api/internal/identity/application"
	"github.com/opusdvs/fitlix/api/internal/platform/database"
	workoutpg "github.com/opusdvs/fitlix/api/internal/workouts/adapters/postgres"
)

func newAuth(store postgres.Store, mailer application.Mailer, key []byte) application.Auth {
	return application.Auth{
		Store:  store,
		Mailer: mailer,
		Key:    key,
		Deletions: database.Transactions[application.Deletion]{
			DB: store.DB,
			Bind: func(tx pgx.Tx) application.Deletion {
				return application.Deletion{
					Identity:  postgres.Deletion{Tx: tx},
					Workouts:  workoutpg.UserData{Tx: tx},
					Exercises: exercisepg.UserData{Tx: tx},
				}
			},
		},
	}
}
