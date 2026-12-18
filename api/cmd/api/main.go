package main

import (
	"context"
	"log"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	httpapi "github.com/opusdvs/fitlix/api/internal/platform/http"
)

func main() {
	// pgx reads the standard PG* connection settings from the environment.
	db, err := pgxpool.New(context.Background(), "")
	if err != nil {
		log.Fatal("invalid PostgreSQL configuration")
	}
	defer db.Close()

	server := &http.Server{
		Addr:              ":8080",
		Handler:           httpapi.NewHandler(db.Ping),
		ReadHeaderTimeout: 5 * time.Second,
		WriteTimeout:      5 * time.Second,
	}
	log.Printf("Fitlix API listening on %s", server.Addr)
	if err := server.ListenAndServe(); err != nil {
		log.Fatal(err)
	}
}
