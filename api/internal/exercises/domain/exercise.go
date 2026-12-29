package domain

import (
	"errors"
	"strings"
	"unicode"
	"unicode/utf8"
)

type ExerciseType string

const (
	Strength ExerciseType = "strength"
	Cardio   ExerciseType = "cardio"
)

type MuscleGroup string

const (
	Chest     MuscleGroup = "chest"
	Back      MuscleGroup = "back"
	Shoulders MuscleGroup = "shoulders"
	Arms      MuscleGroup = "arms"
	Legs      MuscleGroup = "legs"
	Glutes    MuscleGroup = "glutes"
	Abs       MuscleGroup = "abs"
)

type Exercise struct {
	IsPersonal   bool
	IsFavorite   bool
	IsArchived   bool
	IsBodyweight bool
	ID           int64
	Name         string
	Note         string
	Type         ExerciseType
	MuscleGroup  *MuscleGroup
}

var (
	ErrInvalidExercise  = errors.New("invalid exercise")
	ErrExerciseNotFound = errors.New("exercise not found")
	ErrExerciseExists   = errors.New("exercise name already in use")
)

type Draft struct {
	Name        string
	Type        ExerciseType
	MuscleGroup *MuscleGroup
}

func ValidNote(note string) bool {
	return strings.TrimSpace(note) != "" && utf8.RuneCountInString(note) <= 2000 && !strings.ContainsRune(note, 0)
}

func (d Draft) Normalize() (Draft, error) {
	if strings.IndexFunc(d.Name, unicode.IsControl) >= 0 {
		return Draft{}, ErrInvalidExercise
	}
	d.Name = strings.Join(strings.Fields(d.Name), " ")
	if d.Name == "" || utf8.RuneCountInString(d.Name) > 100 {
		return Draft{}, ErrInvalidExercise
	}
	switch d.Type {
	case Strength:
		if d.MuscleGroup == nil {
			return Draft{}, ErrInvalidExercise
		}
		switch *d.MuscleGroup {
		case Chest, Back, Shoulders, Arms, Legs, Glutes, Abs:
		default:
			return Draft{}, ErrInvalidExercise
		}
	case Cardio:
		if d.MuscleGroup != nil {
			return Draft{}, ErrInvalidExercise
		}
	default:
		return Draft{}, ErrInvalidExercise
	}
	return d, nil
}
