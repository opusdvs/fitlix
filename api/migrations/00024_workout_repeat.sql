-- +goose Up
-- Snapshot the source at start. Moving or deleting it must not affect a repeat.
ALTER TABLE workouts.workouts
    ADD COLUMN source_workout_id bigint,
    ADD COLUMN source_workout_version integer,
    ADD COLUMN source_workout_date date,
    ADD CONSTRAINT workouts_repeat_source_check CHECK (
        (source_workout_id IS NULL AND source_workout_version IS NULL AND source_workout_date IS NULL)
        OR (status IN ('active', 'completed') AND source_workout_id IS NOT NULL
            AND source_workout_id > 0 AND source_workout_id <> id
            AND source_workout_version IS NOT NULL AND source_workout_version > 0
            AND source_workout_date IS NOT NULL)
    );

GRANT INSERT (source_workout_id, source_workout_version, source_workout_date)
    ON workouts.workouts TO fitlix_runtime;
