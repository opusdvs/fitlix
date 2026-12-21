-- +goose Up
ALTER TABLE workouts.workout_sets
    ADD COLUMN completed boolean NOT NULL DEFAULT false,
    ADD CONSTRAINT workout_sets_completed_reps_check CHECK (NOT completed OR reps IS NOT NULL);

GRANT UPDATE (completed) ON workouts.workout_sets TO fitlix_runtime;
