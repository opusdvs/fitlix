-- +goose Up
CREATE TABLE workouts.workout_sets (
    workout_id bigint NOT NULL,
    block_id uuid NOT NULL,
    id uuid NOT NULL,
    position integer NOT NULL CHECK (position > 0),
    weight_grams integer CHECK (weight_grams >= 0),
    reps integer CHECK (reps > 0),
    PRIMARY KEY (workout_id, block_id, id),
    FOREIGN KEY (workout_id, block_id)
        REFERENCES workouts.workout_exercises(workout_id, id) ON DELETE CASCADE,
    UNIQUE (workout_id, block_id, position) DEFERRABLE INITIALLY DEFERRED
);

REVOKE UPDATE ON workouts.workout_sets FROM fitlix_runtime;
GRANT UPDATE (position, weight_grams, reps) ON workouts.workout_sets TO fitlix_runtime;
