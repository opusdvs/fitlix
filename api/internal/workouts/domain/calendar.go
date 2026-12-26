package domain

import (
	"time"

	catalog "github.com/opusdvs/fitlix/api/internal/exercises/domain"
)

type Overview struct {
	ActiveWorkout *OverviewActive
	PlannedCount  int
	Plans         []OverviewPlan
	LastCompleted *OverviewCompleted
	Week          Week
}

type OverviewActive struct {
	StartedAt time.Time
	ID        int64
	Version   int32
	Date      string
	Name      string
	Exercises []OverviewProgress
}

type OverviewProgress struct {
	Position          int
	Name              string
	Type              catalog.ExerciseType
	SetCount          int64
	CompletedSetCount int64
	CardioCompleted   bool
}

type OverviewCompleted struct {
	ID        int64
	Version   int32
	Date      string
	Name      string
	Exercises []OverviewResult
}

type OverviewResult struct {
	Position int
	Sets     []SetResult
	OverviewExercise
}

type OverviewPlan struct {
	ID        int64
	Version   int32
	Name      string
	Exercises []OverviewExercise
}

type OverviewExercise struct {
	Name            string
	SetCount        int64
	DurationMinutes *int32
	DistanceMeters  *int32
}

type Week struct {
	CompletedCount int
	PlannedCount   int
	Days           []DayCounts
}

type DayCounts struct {
	Date           string
	CompletedCount int
	PlannedCount   int
}

type CalendarPlan struct {
	ID        int64
	Version   int32
	Name      string
	Notes     string
	Exercises []string
	Goals     []CalendarGoal
}

type CalendarGoal struct {
	SetCount        int64
	DurationMinutes *int32
}

type CalendarResult struct {
	ExerciseCount   int64
	SetCount        int64
	DurationMinutes int64
	DistanceMeters  *int64
}

type CalendarCompleted struct {
	Version int32
	ID      int64
	Name    string
	Result  CalendarResult
}

type CalendarDay struct {
	Date      string
	Plans     []CalendarPlan
	Completed []CalendarCompleted
}

type Calendar struct {
	CompletedCount int
	PlannedCount   int
	Days           []CalendarDay
}
