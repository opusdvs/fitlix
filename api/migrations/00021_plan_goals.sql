-- +goose Up
CREATE TABLE workouts.plan_set_goals (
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

-- A row with two NULLs identifies a cardio block even if the personal
-- exercise later changes type. Strength blocks may have no sets.
CREATE TABLE workouts.plan_cardio_goals (
    workout_id bigint NOT NULL,
    block_id uuid NOT NULL,
    duration_minutes integer CHECK (duration_minutes > 0),
    distance_meters integer CHECK (distance_meters > 0),
    PRIMARY KEY (workout_id, block_id),
    FOREIGN KEY (workout_id, block_id)
        REFERENCES workouts.workout_exercises(workout_id, id) ON DELETE CASCADE
);

REVOKE UPDATE, DELETE ON workouts.plan_set_goals, workouts.plan_cardio_goals FROM fitlix_runtime;
