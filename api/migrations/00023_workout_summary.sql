-- +goose Up
-- Until the first edit the workout itself is the original completion receipt.
ALTER TABLE workouts.workouts
    ADD COLUMN completion_date date,
    ADD COLUMN completion_version integer,
    ADD CONSTRAINT workouts_completion_check CHECK (
        (completion_date IS NULL AND completion_version IS NULL) OR
        (status = 'completed' AND completion_date IS NOT NULL AND completion_version IS NOT NULL
            AND completion_version > 0 AND completion_version < version)
    );

GRANT UPDATE (completion_date, completion_version) ON workouts.workouts TO fitlix_runtime;
