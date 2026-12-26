-- +goose Up
-- A personal exercise already has exactly one owner.
ALTER TABLE exercises.personal_exercises ADD COLUMN is_favorite boolean NOT NULL DEFAULT false;
GRANT UPDATE (is_favorite) ON exercises.personal_exercises TO fitlix_runtime;

CREATE TABLE exercises.shared_favorites (
    owner_id bigint NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
    exercise_id bigint NOT NULL REFERENCES exercises.exercises(id) ON DELETE CASCADE,
    PRIMARY KEY (owner_id, exercise_id)
);
CREATE INDEX shared_favorites_exercise ON exercises.shared_favorites (exercise_id);
REVOKE UPDATE ON exercises.shared_favorites FROM fitlix_runtime;
