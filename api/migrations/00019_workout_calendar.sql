-- +goose Up
ALTER TABLE workouts.workouts
    DROP CONSTRAINT workouts_status_check,
    ALTER COLUMN started_at DROP NOT NULL,
    ALTER COLUMN utc_offset_minutes DROP NOT NULL,
    ADD CONSTRAINT workouts_status_check CHECK (
        (status = 'planned' AND started_at IS NULL AND utc_offset_minutes IS NULL)
        OR
        (status IN ('active', 'completed') AND started_at IS NOT NULL AND utc_offset_minutes IS NOT NULL)
    );

CREATE INDEX workouts_by_owner_date ON workouts.workouts (owner_id, workout_date);
DROP INDEX workouts.workouts_by_owner;
