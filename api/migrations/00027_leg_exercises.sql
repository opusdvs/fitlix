-- +goose Up
INSERT INTO exercises.exercises (name, type, muscle_group) VALUES
    ('Фронтальный присед со штангой', 'strength', 'legs'),
    ('Доброе утро', 'strength', 'legs');
