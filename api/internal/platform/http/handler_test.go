package httpapi

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestHealth(t *testing.T) {
	for _, tt := range []struct {
		name string
		err  error
		code int
		body string
	}{
		{"ready", nil, http.StatusOK, `{"status":"ok"}`},
		{"offline", errors.New("private database details"), http.StatusServiceUnavailable, `{"status":"unavailable"}`},
		{"timeout", context.DeadlineExceeded, http.StatusServiceUnavailable, `{"status":"unavailable"}`},
	} {
		t.Run(tt.name, func(t *testing.T) {
			handler := NewHandler(func(ctx context.Context) error {
				if _, ok := ctx.Deadline(); !ok {
					t.Fatal("database ping has no deadline")
				}
				return tt.err
			})
			w := httptest.NewRecorder()
			handler.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/v1/health", nil))
			if w.Code != tt.code || strings.TrimSpace(w.Body.String()) != tt.body {
				t.Fatalf("got %d %q, want %d %q", w.Code, w.Body.String(), tt.code, tt.body)
			}
			if w.Header().Get("Content-Type") != "application/json" || w.Header().Get("Cache-Control") != "no-store" {
				t.Errorf("unexpected response headers: %v", w.Header())
			}
		})
	}
}
