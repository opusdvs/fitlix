package httpapi

import (
	"context"
	"encoding/json"
	"net/http"
	"time"
)

func NewHandler(ping func(context.Context) error) *http.ServeMux {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/v1/health", func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer cancel()

		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		status := "ok"
		if err := ping(ctx); err != nil {
			w.WriteHeader(http.StatusServiceUnavailable)
			status = "unavailable"
		}
		json.NewEncoder(w).Encode(map[string]string{"status": status})
	})
	return mux
}

type SessionHandler func(http.ResponseWriter, *http.Request, int64) error

// SessionRoutes only registers actions that receive an authenticated owner.
type SessionRoutes func(pattern string, action SessionHandler)
