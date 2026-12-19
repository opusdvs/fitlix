package domain

import (
	"errors"
	"time"
)

var ErrInvalidOffset = errors.New("invalid UTC offset")

type ActiveWorkout struct {
	ID        int64
	Date      string
	StartedAt time.Time
}

func LocalStart(now time.Time, offsetMinutes int) (time.Time, error) {
	if offsetMinutes < -12*60 || offsetMinutes > 14*60 {
		return time.Time{}, ErrInvalidOffset
	}
	return now.In(time.FixedZone("", offsetMinutes*60)), nil
}
