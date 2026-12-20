package domain

type CalendarDay struct {
	Date           string
	CompletedCount int64
	PlannedCount   int64
}

type Calendar struct {
	CompletedCount int64
	PlannedCount   int64
	Days           []CalendarDay
}
