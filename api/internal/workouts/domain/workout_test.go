package domain_test

import (
	"testing"
	"time"

	"github.com/opusdvs/fitlix/api/internal/workouts/domain"
)

func TestWorkoutDuration(t *testing.T) {
	start := time.Date(2026, 12, 18, 18, 0, 0, 0, time.FixedZone("", 3*3600))
	w := domain.ActiveWorkout{StartedAt: start, Details: domain.Details{Date: "2026-12-18"}}
	for _, tc := range []struct {
		finish time.Time
		want   int64
	}{
		{time.Date(2026, 12, 18, 15, 45, 0, 0, time.UTC), 2700},
		{start.Add(7*time.Hour + 999*time.Millisecond), 25200},
		{start.Add(-time.Second), 0},
	} {
		if got := w.DurationSeconds(tc.finish); got == nil || *got != tc.want {
			t.Errorf("finish %s: got %v, want %d seconds", tc.finish, got, tc.want)
		}
	}
	w.Date = "2026-12-17"
	if w.DurationSeconds(start.Add(45*time.Minute)) != nil {
		t.Fatal("time spent entering a past workout is not its duration")
	}
}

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
		start, err := domain.LocalStart(now, tc.offset, nil)
		if err != nil || start.StartedAt.Format(time.RFC3339) != tc.want || start.Date != tc.want[:10] {
			t.Errorf("start %s offset %d: got %v, %v, want %s", tc.utc, tc.offset, start, err, tc.want)
		}
	}
}

func TestWorkoutDateUsesOriginalOffset(t *testing.T) {
	now := time.Date(2026, 12, 31, 18, 15, 0, 0, time.UTC)
	start, _ := domain.LocalStart(now.Add(-48*time.Hour), 345, nil)
	details := domain.Details{Date: "2027-01-01", Version: 1}
	if details.Validate(now.Add(-time.Second), start.StartedAt) != domain.ErrInvalidDetails {
		t.Fatal("accepted tomorrow")
	}
	if err := details.Validate(now, start.StartedAt); err != nil {
		t.Fatal("rejected today at local midnight", err)
	}
}

func TestStartOnSelectedDate(t *testing.T) {
	now := time.Date(2026, 12, 31, 21, 0, 0, 0, time.UTC)
	date := "2027-01-01"
	if _, err := domain.LocalStart(now, -240, &date); err != domain.ErrInvalidDetails {
		t.Fatal("accepted tomorrow at UTC-4", err)
	}
	start, err := domain.LocalStart(now, 180, &date)
	if err != nil || start.Date != date || !start.StartedAt.Equal(now) {
		t.Fatal("rejected local midnight at UTC+3", start, err)
	}
	date = "2024-02-29"
	start, err = domain.LocalStart(now, 180, &date)
	if err != nil || start.Date != date || start.StartedAt.Format(time.RFC3339) != "2027-01-01T00:00:00+03:00" {
		t.Fatal("backdating changed the start time", start, err)
	}
}

func TestPlanEditLocalMidnight(t *testing.T) {
	now := time.Date(2026, 12, 31, 21, 0, 0, 0, time.UTC)
	details := domain.Details{Date: "2027-01-01", Version: 1}
	if details.ValidatePlanEdit("2026-12-29", now, 180) != domain.ErrInvalidDetails {
		t.Fatal("cannot move a missed plan to today")
	}
	if err := details.ValidatePlanEdit("2026-12-29", now, 179); err != nil {
		t.Fatal("local date is still tomorrow", err)
	}
	for _, date := range []string{"2026-12-29", "2027-01-01"} {
		details.Date = date
		if err := details.ValidatePlanEdit(date, now, 180); err != nil {
			t.Fatal("editing without changing the date", err)
		}
	}
}

func TestPlanStartAtLocalMidnight(t *testing.T) {
	midnight := time.Date(2026, 12, 31, 21, 0, 0, 0, time.UTC)
	plan := domain.Plan{Details: domain.Details{Date: "2027-01-01", Version: 2}}
	for _, tc := range []struct {
		offset time.Duration
		want   error
	}{{-time.Second, domain.ErrInvalidDetails}, {0, nil}, {24 * time.Hour, nil}} {
		start, _ := domain.LocalStart(midnight.Add(tc.offset), 180, nil)
		if err := plan.ValidateStart(2, start, 0, 0); err != tc.want {
			t.Fatal(start.Date, err)
		}
	}
	start, _ := domain.LocalStart(midnight, 180, nil)
	if err := plan.ValidateStart(2, start, 42, 0); err != domain.ErrWorkoutActive {
		t.Fatal(err)
	}
	if err := plan.ValidateStart(1, start, 42, 42); err != domain.ErrConflict {
		t.Fatal(err)
	}
	if err := plan.ValidateStart(2, start, 42, 42); err != nil {
		t.Fatal(err)
	}
}

func TestSummaryEditUsesDeviceDay(t *testing.T) {
	now := time.Date(2026, 12, 31, 21, 0, 0, 0, time.UTC)
	details := domain.Details{Date: "2027-01-01", Version: 4}
	if err := details.ValidateSummaryEdit(now, 179); err != domain.ErrInvalidDetails {
		t.Fatal("accepted a future date", err)
	}
	if err := details.ValidateSummaryEdit(now, 180); err != nil {
		t.Fatal("rejected local midnight", err)
	}
}
