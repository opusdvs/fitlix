-- +goose Up
ALTER TABLE exercises.personal_exercises
    ADD COLUMN note text NOT NULL DEFAULT '' CHECK (length(note) <= 2000);
GRANT UPDATE (note) ON exercises.personal_exercises TO fitlix_runtime;

CREATE TABLE exercises.shared_notes (
    owner_id bigint NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
    exercise_id bigint NOT NULL REFERENCES exercises.exercises(id) ON DELETE CASCADE,
    note text NOT NULL CHECK (length(note) BETWEEN 1 AND 2000),
    PRIMARY KEY (owner_id, exercise_id)
);
CREATE INDEX shared_notes_exercise ON exercises.shared_notes (exercise_id);
REVOKE UPDATE ON exercises.shared_notes FROM fitlix_runtime;
GRANT UPDATE (note) ON exercises.shared_notes TO fitlix_runtime;
