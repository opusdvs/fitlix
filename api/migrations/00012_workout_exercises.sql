-- +goose Up
-- exercise_id uses the shared ID space of both catalog tables. Visibility and
-- personal exercise deletion are checked in the same transaction as the list.
CREATE TABLE workouts.workout_exercises (
    workout_id bigint NOT NULL REFERENCES workouts.workouts(id) ON DELETE CASCADE,
    id uuid NOT NULL,
    exercise_id bigint NOT NULL CHECK (exercise_id > 0),
    position integer NOT NULL CHECK (position > 0),
    PRIMARY KEY (workout_id, id),
    UNIQUE (workout_id, position) DEFERRABLE INITIALLY DEFERRED
);

REVOKE UPDATE ON workouts.workout_exercises FROM fitlix_runtime;
GRANT UPDATE (position) ON workouts.workout_exercises TO fitlix_runtime;
