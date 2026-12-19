-- +goose Up
GRANT UPDATE (name, type, muscle_group) ON exercises.personal_exercises TO fitlix_runtime;
