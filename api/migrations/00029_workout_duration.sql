-- +goose Up
-- No measurement exists for earlier workouts or entries made for a past day.
ALTER TABLE workouts.workouts
    ADD COLUMN duration_seconds bigint,
    ADD CONSTRAINT workouts_duration_check CHECK (
        duration_seconds IS NULL OR (status = 'completed' AND duration_seconds >= 0)
    );

GRANT UPDATE (duration_seconds) ON workouts.workouts TO fitlix_runtime;
