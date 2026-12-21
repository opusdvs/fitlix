-- +goose Up
GRANT UPDATE (status) ON workouts.workouts TO fitlix_runtime;
