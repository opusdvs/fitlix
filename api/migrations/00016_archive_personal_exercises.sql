-- +goose Up
ALTER TABLE exercises.personal_exercises ADD COLUMN archived_at timestamptz;
GRANT UPDATE (archived_at) ON exercises.personal_exercises TO fitlix_runtime;

-- A new exercise may reuse the name, but never the ID used in past workouts.
DROP INDEX exercises.personal_exercises_owner_name_unique;
CREATE UNIQUE INDEX personal_exercises_owner_name_unique
    ON exercises.personal_exercises (owner_id, replace(lower(name), 'ё', 'е'))
    WHERE archived_at IS NULL;
