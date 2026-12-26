package domain

import (
	"errors"
	"slices"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	catalog "github.com/opusdvs/fitlix/api/internal/exercises/domain"
)

var (
	ErrInvalidOffset  = errors.New("invalid UTC offset")
	ErrInvalidDetails = errors.New("invalid workout details")
	ErrNotFound       = errors.New("active workout not found")
	ErrConflict       = errors.New("workout version conflict")
	ErrPlanConflict   = errors.New("plan request already used")
	ErrWorkoutActive  = errors.New("another workout is active")
)

// SourceWorkout is a snapshot, independent of later edits to the original.
type SourceWorkout struct {
	ID      int64
	Version int32
	Date    string
}

func (s *SourceWorkout) Matches(id int64, version int32) bool {
	return s != nil && s.ID == id && s.Version == version
}

func (s SourceWorkout) ValidateRepeat(version int32, hasActive bool) error {
	if version != s.Version {
		return ErrConflict
	}
	if hasActive {
		return ErrWorkoutActive
	}
	return nil
}

type ActiveWorkout struct {
	ID              int64
	StartedAt       time.Time
	Exercises       []WorkoutExercise
	SourcePlan      *SourcePlan
	SourceWorkout   *SourceWorkout
	PreviousResults []PreviousResult
	Details
}

// SourcePlan stays unchanged when the athlete edits the recording.
type SourcePlan struct {
	Name  string
	Date  string
	Goals []Block
}

type Details struct {
	Name    string
	Date    string
	Notes   string
	Version int32
}

func (d Details) Validate(now time.Time, startedAt time.Time) error {
	if d.Version < 1 || !d.validText() {
		return ErrInvalidDetails
	}
	return validateDate(d.Date, now.In(startedAt.Location()))
}

func (d Details) validText() bool {
	return utf8.RuneCountInString(d.Name) <= 100 && strings.IndexFunc(d.Name, unicode.IsControl) < 0 &&
		utf8.RuneCountInString(d.Notes) <= 2000 && !strings.ContainsRune(d.Notes, 0)
}

func validateDate(value string, localNow time.Time) error {
	date, err := time.Parse(time.DateOnly, value)
	if err != nil || date.Year() < 1 || value > localNow.Format(time.DateOnly) {
		return ErrInvalidDetails
	}
	return nil
}

type WorkoutStart struct {
	StartedAt time.Time
	Date      string
}

func localTime(now time.Time, offsetMinutes int) (time.Time, error) {
	if offsetMinutes < -12*60 || offsetMinutes > 14*60 {
		return time.Time{}, ErrInvalidOffset
	}
	return now.In(time.FixedZone("", offsetMinutes*60)), nil
}

// Plans and repeats always start today, even when their source has a different date.
func StartFromRecord(now time.Time, version int32, offsetMinutes int) (WorkoutStart, error) {
	if version < 1 {
		return WorkoutStart{}, ErrInvalidDetails
	}
	return LocalStart(now, offsetMinutes, nil)
}

func LocalStart(now time.Time, offsetMinutes int, date *string) (WorkoutStart, error) {
	local, err := localTime(now, offsetMinutes)
	if err != nil {
		return WorkoutStart{}, err
	}
	if date == nil {
		return WorkoutStart{StartedAt: local, Date: local.Format(time.DateOnly)}, nil
	}
	if err := validateDate(*date, local); err != nil {
		return WorkoutStart{}, err
	}
	return WorkoutStart{StartedAt: local, Date: *date}, nil
}

type Completion struct {
	ID      int64
	Date    string
	Version int32
}

// Compare the recorded day with the start in its original offset, even after midnight.
func (w ActiveWorkout) DurationSeconds(finishedAt time.Time) *int64 {
	if w.Date != w.StartedAt.Format(time.DateOnly) {
		return nil
	}
	seconds := max(int64(0), int64(finishedAt.Sub(w.StartedAt)/time.Second))
	return &seconds
}

func (w ActiveWorkout) Complete(version int32) (Completion, *ActiveWorkout, error) {
	if w.Version != version {
		return Completion{}, &w, ErrConflict
	}
	for _, block := range w.Exercises {
		if block.Cardio != nil && block.Cardio.Completed {
			return Completion{w.ID, w.Date, version + 1}, nil, nil
		}
		for _, set := range block.Sets {
			if set.IsCompleted() {
				return Completion{w.ID, w.Date, version + 1}, nil, nil
			}
		}
	}
	return Completion{}, nil, ErrInvalidExercises
}

type Plan struct {
	ID int64
	Details
	Exercises []PlanExercise
}

// A retry reopens the original recording even after a time zone change.
// Zero means the owner or the plan has no recording in progress.
func (p Plan) ValidateStart(version int32, start WorkoutStart, activeID, recordingID int64) error {
	if version != p.Version {
		return ErrConflict
	}
	if activeID != 0 && activeID == recordingID {
		return nil
	}
	if p.Date > start.Date {
		return ErrInvalidDetails
	}
	if activeID != 0 || recordingID != 0 {
		return ErrWorkoutActive
	}
	return nil
}

// Keep the plan's original blocks independent of subsequent catalog edits.
type PlanExercise struct {
	Block
	Exercise catalog.Exercise
}

func (p Plan) ValidateExerciseTypes() error {
	for _, saved := range p.Exercises {
		if (saved.Cardio != nil) != (saved.Exercise.Type == catalog.Cardio) {
			return ErrInvalidExercises
		}
	}
	return nil
}

// Use the original structure, never the goals, as the first draft of results.
func (p Plan) StartExercises() ([]WorkoutExercise, error) {
	if err := p.ValidateExerciseTypes(); err != nil {
		return nil, err
	}
	blocks := make([]WorkoutExercise, len(p.Exercises))
	for i, saved := range p.Exercises {
		blocks[i] = emptyExercise(saved.ID, saved.Exercise, saved.Sets)
	}
	return blocks, nil
}

// PlanStructure keeps every row, including skipped sets, but never turns results into goals.
func PlanStructure(exercises []WorkoutExercise) []PlanExercise {
	blocks := make([]PlanExercise, len(exercises))
	for i, saved := range exercises {
		empty := emptyExercise(saved.ID, saved.Exercise, saved.Sets)
		blocks[i] = PlanExercise{
			Exercise: saved.Exercise,
			Block:    Block{ID: saved.ID, ExerciseID: saved.Exercise.ID, Sets: empty.Sets, Cardio: empty.Cardio},
		}
	}
	return blocks
}

// RepeatExercises keeps skipped rows and repeated occurrences in their original order.
func RepeatExercises(exercises []WorkoutExercise) []WorkoutExercise {
	blocks := make([]WorkoutExercise, len(exercises))
	for i, saved := range exercises {
		blocks[i] = emptyExercise(saved.ID, saved.Exercise, saved.Sets)
	}
	return blocks
}

func emptyExercise(id string, exercise catalog.Exercise, sets []Set) WorkoutExercise {
	block := WorkoutExercise{ID: id, Exercise: exercise}
	if exercise.Type == catalog.Cardio {
		block.Cardio = &CardioResult{}
	} else {
		block.Sets = make([]Set, len(sets))
		for j, set := range sets {
			block.Sets[j] = Set{ID: set.ID}
		}
	}
	return block
}

// Matches compares only values supplied by the client. A catalog rename or
// archive after saving must not turn a retry into a conflict.
func (p Plan) Matches(details Details, blocks []Block) bool {
	return p.Details == details && p.SameBlocks(blocks)
}

func (p Plan) SameBlocks(blocks []Block) bool {
	if len(p.Exercises) != len(blocks) {
		return false
	}
	for i, saved := range p.Exercises {
		block := blocks[i]
		if saved.ID != block.ID || saved.ExerciseID != block.ExerciseID ||
			!slices.EqualFunc(saved.Sets, block.Sets, sameSetGoal) || !sameCardioGoal(saved.Cardio, block.Cardio) {
			return false
		}
	}
	return true
}

func sameCardioGoal(a, b *CardioResult) bool {
	if a == nil || b == nil {
		return a == b
	}
	return sameGoal(a.DurationMinutes, b.DurationMinutes) && sameGoal(a.DistanceMeters, b.DistanceMeters)
}

func sameSetGoal(a, b Set) bool {
	return a.ID == b.ID && sameGoal(a.WeightGrams, b.WeightGrams) && sameGoal(a.Reps, b.Reps)
}

func sameGoal(a, b *int32) bool {
	return a == b || a != nil && b != nil && *a == *b
}

// A valid request for a past day can only replay a saved plan.
func (d Details) CanCreatePlan(now time.Time, offsetMinutes int, requestID string) (bool, error) {
	if !uuidPattern.MatchString(requestID) {
		return false, ErrInvalidDetails
	}
	today, err := d.validatePlanDetails(now, offsetMinutes)
	return err == nil && d.Date >= today, err
}

func (d Details) ValidatePlanEdit(originalDate string, now time.Time, offsetMinutes int) error {
	today, err := d.validatePlanDetails(now, offsetMinutes)
	if err != nil {
		return err
	}
	if d.Version < 1 || (d.Date <= today && d.Date != originalDate) {
		return ErrInvalidDetails
	}
	return nil
}

func (d Details) validatePlanDetails(now time.Time, offsetMinutes int) (today string, err error) {
	local, err := localTime(now, offsetMinutes)
	if err != nil {
		return "", err
	}
	date, err := time.Parse(time.DateOnly, d.Date)
	if err != nil || date.Year() < 1 || !d.validText() {
		return "", ErrInvalidDetails
	}
	return local.Format(time.DateOnly), nil
}
