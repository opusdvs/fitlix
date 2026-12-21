package domain

type Comparison struct {
	Date   string
	Sets   []SetComparison
	Cardio *CardioComparison
}

type CardioComparison struct {
	Previous             PreviousCardio
	DurationMinutesDelta int32
	DistanceMetersDelta  *int32
}

type SetComparison struct {
	Previous         SetResult
	WeightGramsDelta *int32
	RepsDelta        int32
}

func difference(current, previous *int32) *int32 {
	if current == nil || previous == nil {
		return nil
	}
	delta := *current - *previous
	return &delta
}

// Compare uses the current set numbers, including gaps left by skipped sets.
func (e ExerciseResult) Compare(previous *Performance) *Comparison {
	if previous == nil || (previous.Cardio != nil) != (e.Cardio != nil) {
		return nil
	}
	result := &Comparison{Date: previous.Date}
	if old := previous.Cardio; old != nil {
		result.Cardio = &CardioComparison{
			Previous:             *old,
			DurationMinutesDelta: *e.Cardio.DurationMinutes - old.DurationMinutes,
			DistanceMetersDelta:  difference(e.Cardio.DistanceMeters, old.DistanceMeters),
		}
		return result
	}
	byNumber := make(map[int]SetResult, len(previous.Sets))
	for _, set := range previous.Sets {
		byNumber[set.Number] = set
	}
	for _, set := range e.Sets {
		if old, ok := byNumber[set.Number]; ok {
			result.Sets = append(result.Sets, SetComparison{
				Previous:         old,
				WeightGramsDelta: difference(set.WeightGrams, old.WeightGrams),
				RepsDelta:        set.Reps - old.Reps,
			})
		}
	}
	if len(result.Sets) == 0 {
		return nil
	}
	return result
}
