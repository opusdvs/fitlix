package domain

type Catalog struct {
	Items  []Exercise
	Recent []RecentExercise
}

type RecentExercise struct {
	ExerciseID int64
	Date       string
}
