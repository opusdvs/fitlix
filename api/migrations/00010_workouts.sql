-- +goose Up
CREATE TABLE workouts.workouts (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    owner_id bigint NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
    status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed')),
    workout_date date NOT NULL,
    started_at timestamptz NOT NULL,
    utc_offset_minutes smallint NOT NULL CHECK (utc_offset_minutes BETWEEN -720 AND 840)
);

CREATE UNIQUE INDEX workouts_one_active_per_owner
    ON workouts.workouts (owner_id) WHERE status = 'active';
CREATE INDEX workouts_by_owner ON workouts.workouts (owner_id);

REVOKE INSERT, UPDATE ON workouts.workouts FROM fitlix_runtime;
GRANT INSERT (owner_id, workout_date, started_at, utc_offset_minutes)
    ON workouts.workouts TO fitlix_runtime;
