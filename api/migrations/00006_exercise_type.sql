-- +goose Up
ALTER TABLE exercises.exercises ADD COLUMN type text
    CHECK (type IN ('strength', 'cardio'));

UPDATE exercises.exercises
SET type = CASE WHEN name IN (
    'Бег',
    'Ходьба',
    'Езда на велосипеде',
    'Велотренажёр',
    'Эллиптический тренажёр',
    'Гребной тренажёр',
    'Плавание',
    'Прыжки со скакалкой'
) THEN 'cardio' ELSE 'strength' END;

ALTER TABLE exercises.exercises ALTER COLUMN type SET NOT NULL;
