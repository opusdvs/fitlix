-- +goose Up
CREATE TABLE workouts.workout_cardio_results (
    workout_id bigint NOT NULL,
    block_id uuid NOT NULL,
    duration_minutes integer CHECK (duration_minutes > 0),
    distance_meters integer CHECK (distance_meters > 0),
    completed boolean NOT NULL DEFAULT false,
    PRIMARY KEY (workout_id, block_id),
    FOREIGN KEY (workout_id, block_id)
        REFERENCES workouts.workout_exercises(workout_id, id) ON DELETE CASCADE,
    CHECK (NOT completed OR duration_minutes IS NOT NULL)
);

REVOKE UPDATE ON workouts.workout_cardio_results FROM fitlix_runtime;
GRANT UPDATE (duration_minutes, distance_meters, completed) ON workouts.workout_cardio_results TO fitlix_runtime;
