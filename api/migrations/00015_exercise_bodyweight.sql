-- +goose Up
ALTER TABLE exercises.exercises
    ADD COLUMN is_bodyweight boolean NOT NULL DEFAULT false,
    ADD CONSTRAINT exercises_bodyweight_check CHECK (NOT is_bodyweight OR type = 'strength');

UPDATE exercises.exercises
SET is_bodyweight = true
WHERE name IN (
    'Отжимания от пола',
    'Отжимания на брусьях',
    'Подтягивания',
    'Гиперэкстензия',
    'Приседания',
    'Выпады вперёд',
    'Выпады назад',
    'Болгарские выпады',
    'Подъёмы на носки стоя',
    'Ягодичный мост',
    'Скручивания',
    'Подъём ног в висе'
);
