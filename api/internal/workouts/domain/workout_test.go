package domain_test

import (
	"testing"
	"time"

	"github.com/opusdvs/fitlix/api/internal/workouts/domain"
)

func TestLocalStart(t *testing.T) {
	for _, tc := range []struct {
		utc    string
		offset int
		want   string
	}{
		{"2026-12-31T21:00:00Z", 180, "2027-01-01T00:00:00+03:00"},
		{"2024-03-01T03:30:00Z", -240, "2024-02-29T23:30:00-04:00"},
		{"2026-01-01T10:00:00Z", 840, "2026-01-02T00:00:00+14:00"},
		{"2026-01-01T00:00:00Z", -720, "2025-12-31T12:00:00-12:00"},
		{"2026-05-01T18:15:00Z", 345, "2026-05-02T00:00:00+05:45"},
	} {
		now, err := time.Parse(time.RFC3339, tc.utc)
		if err != nil {
			t.Fatal(err)
		}
		start, err := domain.LocalStart(now, tc.offset)
		if err != nil || start.Format(time.RFC3339) != tc.want {
			t.Errorf("start %s offset %d: got %v, %v, want %s", tc.utc, tc.offset, start, err, tc.want)
		}
	}
}
