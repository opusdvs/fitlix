package domain

// Each metric has its own baseline. A missing weight never suppresses a reps record.
type ExerciseRecords struct {
	WeightGrams *PersonalRecord
	Reps        PersonalRecord
}

type PersonalRecord struct {
	PreviousValue int32
	PreviousDate  string
	Improvement   *RecordSet
}

type RecordSet struct {
	Position int
	Number   int
	Value    int32
}

func (r *PersonalRecord) consider(position, number int, value int32) {
	if value <= r.PreviousValue || (r.Improvement != nil && value <= r.Improvement.Value) {
		return
	}
	r.Improvement = &RecordSet{Position: position, Number: number, Value: value}
}

// Completed results are in recording order. Equal maxima keep the first
// winning set, even if the same exercise occurs in several blocks.
func (s *Summary) MarkRecords(previous map[int64]*ExerciseRecords) {
	for _, block := range s.Exercises {
		records := previous[block.ExerciseID]
		if records == nil {
			continue
		}
		for _, set := range block.Sets {
			if records.WeightGrams != nil && set.WeightGrams != nil {
				records.WeightGrams.consider(block.Position, set.Number, *set.WeightGrams)
			}
			records.Reps.consider(block.Position, set.Number, set.Reps)
		}
	}
	s.PersonalRecords = previous
}
