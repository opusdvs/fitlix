-- +goose Up
ALTER TABLE exercises.exercises ADD COLUMN muscle_group text;

UPDATE exercises.exercises
SET muscle_group = CASE
    WHEN name IN (
        'Жим штанги лёжа',
        'Жим гантелей лёжа',
        'Жим гантелей на наклонной скамье',
        'Разведение гантелей лёжа',
        'Отжимания от пола',
        'Отжимания на брусьях'
    ) THEN 'chest'
    WHEN name IN (
        'Подтягивания',
        'Становая тяга',
        'Тяга верхнего блока',
        'Тяга горизонтального блока',
        'Тяга гантели',
        'Тяга штанги в наклоне',
        'Гиперэкстензия'
    ) THEN 'back'
    WHEN name IN ('Жим штанги стоя', 'Жим гантелей сидя', 'Махи гантелями в стороны') THEN 'shoulders'
    WHEN name IN ('Сгибание рук с гантелями', 'Разгибание рук на блоке') THEN 'arms'
    WHEN name IN (
        'Приседания',
        'Приседания с гантелями',
        'Приседания со штангой',
        'Выпады вперёд',
        'Выпады назад',
        'Болгарские выпады',
        'Жим ногами',
        'Разгибание ног в тренажёре',
        'Сгибание ног в тренажёре',
        'Подъёмы на носки стоя'
    ) THEN 'legs'
    WHEN name IN ('Ягодичный мост', 'Румынская тяга') THEN 'glutes'
    WHEN name IN ('Скручивания', 'Подъём ног в висе') THEN 'abs'
END
WHERE type = 'strength';

ALTER TABLE exercises.exercises ADD CONSTRAINT exercises_muscle_group_check CHECK (
    (type = 'strength' AND muscle_group IS NOT NULL AND
        muscle_group IN ('chest', 'back', 'shoulders', 'arms', 'legs', 'glutes', 'abs'))
    OR (type = 'cardio' AND muscle_group IS NULL)
);
