package workouthttp

import "github.com/opusdvs/fitlix/api/internal/workouts/domain"

type exerciseRecords struct {
	WeightGrams *personalRecord `json:"weightGrams,omitempty"`
	Reps        personalRecord  `json:"reps"`
}

type personalRecord struct {
	PreviousValue int32      `json:"previousValue"`
	PreviousDate  string     `json:"previousDate"`
	Improvement   *recordSet `json:"improvement,omitempty"`
}

type recordSet struct {
	Position int   `json:"position"`
	Number   int   `json:"number"`
	Value    int32 `json:"value"`
}

func recordPayload(r domain.PersonalRecord) personalRecord {
	return personalRecord{r.PreviousValue, r.PreviousDate, (*recordSet)(r.Improvement)}
}

func recordsPayload(records map[int64]*domain.ExerciseRecords) map[int64]exerciseRecords {
	result := make(map[int64]exerciseRecords, len(records))
	for id, r := range records {
		item := exerciseRecords{Reps: recordPayload(r.Reps)}
		if r.WeightGrams != nil {
			item.WeightGrams = new(recordPayload(*r.WeightGrams))
		}
		result[id] = item
	}
	return result
}
