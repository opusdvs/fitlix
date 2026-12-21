-- +goose Up
ALTER TABLE workouts.workouts
    ADD COLUMN name text NOT NULL DEFAULT '' CHECK (char_length(name) <= 100),
    ADD COLUMN notes text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 2000),
    ADD COLUMN version integer NOT NULL DEFAULT 1 CHECK (version > 0);

GRANT UPDATE (name, workout_date, notes, version) ON workouts.workouts TO fitlix_runtime;
