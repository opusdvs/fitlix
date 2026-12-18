-- +goose Up
CREATE SCHEMA identity;
CREATE SCHEMA exercises;
CREATE SCHEMA workouts;

GRANT USAGE ON SCHEMA identity, exercises, workouts TO fitlix_runtime;
ALTER DEFAULT PRIVILEGES IN SCHEMA identity, exercises, workouts
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO fitlix_runtime;
ALTER DEFAULT PRIVILEGES IN SCHEMA identity, exercises, workouts
    GRANT USAGE ON SEQUENCES TO fitlix_runtime;
