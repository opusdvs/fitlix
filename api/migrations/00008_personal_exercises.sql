-- +goose Up
-- Both catalogs use the same ID space. Older API versions still read only
-- exercises.exercises, including after a rollback.
GRANT USAGE ON SEQUENCE exercises.exercises_id_seq TO fitlix_runtime;

CREATE TABLE exercises.personal_exercises (
    id bigint PRIMARY KEY DEFAULT nextval('exercises.exercises_id_seq'),
    owner_id bigint NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
    name text COLLATE "ru-x-icu" NOT NULL
        CHECK (length(name) BETWEEN 1 AND 100 AND name = btrim(name) AND name NOT LIKE '%  %'
               AND name !~ '[[:cntrl:]]'),
    type text NOT NULL CHECK (type IN ('strength', 'cardio')),
    muscle_group text,
    CHECK (
        (type = 'strength' AND muscle_group IS NOT NULL AND
            muscle_group IN ('chest', 'back', 'shoulders', 'arms', 'legs', 'glutes', 'abs'))
        OR (type = 'cardio' AND muscle_group IS NULL)
    )
);
-- The domain stores names with trimmed, single spaces.
CREATE UNIQUE INDEX personal_exercises_owner_name_unique
    ON exercises.personal_exercises (owner_id, replace(lower(name), 'ё', 'е'));

REVOKE INSERT, UPDATE ON exercises.personal_exercises FROM fitlix_runtime;
GRANT INSERT (owner_id, name, type, muscle_group) ON exercises.personal_exercises TO fitlix_runtime;
