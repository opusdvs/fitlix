-- +goose Up
-- Keep shared IDs used by existing workouts, plans, notes and favourites.
UPDATE exercises.exercises AS e
SET name = names.new_name
FROM (VALUES
    ('Жим гантелей на наклонной скамье', 'Жим гантелей лёжа на наклонной скамье'),
    ('Отжимания от пола', 'Отжимания'),
    ('Тяга верхнего блока', 'Вертикальная тяга на верхнем блоке'),
    ('Тяга горизонтального блока', 'Горизонтальная тяга сидя в блоке'),
    ('Махи гантелями в стороны', 'Подъём рук с гантелями в стороны'),
    ('Приседания со штангой', 'Приседания со штангой на плечах'),
    ('Фронтальный присед со штангой', 'Фронтальные приседания со штангой'),
    ('Доброе утро', 'Доброе утро со штангой'),
    ('Становая тяга', 'Классическая становая тяга со штангой'),
    ('Разгибание рук на блоке', 'Разгибание рук в верхнем блоке с прямой ручкой')
) AS names(old_name, new_name)
WHERE e.name = names.old_name;

UPDATE exercises.exercises
SET muscle_group = 'legs'
WHERE name IN ('Классическая становая тяга со штангой', 'Румынская тяга');

INSERT INTO exercises.exercises (name, type, muscle_group, is_bodyweight) VALUES
    ('Жим штанги лёжа с паузой', 'strength', 'chest', false),
    ('Сведение рук с гантелями на наклонной скамье', 'strength', 'chest', false),
    ('Сведение согнутых рук в тренажёре', 'strength', 'chest', false),
    ('Жим лёжа на горизонтальной скамье в Смите', 'strength', 'chest', false),
    ('Жим лёжа на наклонной скамье в Смите', 'strength', 'chest', false),
    ('Тяга Т-грифа в наклоне', 'strength', 'back', false),
    ('Тяга в наклоне одной рукой в нижнем блоке', 'strength', 'back', false),
    ('Пуловер с канатом в блоке', 'strength', 'back', false),
    ('Гиперэкстензия с отягощением за головой', 'strength', 'back', false),
    ('Гиперэкстензия со штангой в руках', 'strength', 'back', false),
    ('Жим из-за головы в тренажёре Смита', 'strength', 'shoulders', false),
    ('Подъём одной руки с гантелью в сторону', 'strength', 'shoulders', false),
    ('Разведение одной рукой в нижнем блоке', 'strength', 'shoulders', false),
    ('Отведение руки в кроссовере', 'strength', 'shoulders', false),
    ('Приседания со штангой на плечах с паузой', 'strength', 'legs', false),
    ('Гакк-приседания в тренажёре', 'strength', 'legs', false),
    ('Ягодичный мост в тренажёре Смита', 'strength', 'legs', false),
    ('Ягодичный мост со штангой', 'strength', 'legs', false),
    ('Становая тяга сумо со штангой', 'strength', 'legs', false),
    ('Сгибание рук со штангой', 'strength', 'arms', false),
    ('Концентрированное сгибание руки с гантелью', 'strength', 'arms', false),
    ('Сгибание рук с гантелями молотковым хватом', 'strength', 'arms', false),
    ('Сгибание рук со штангой на скамье Скотта', 'strength', 'arms', false),
    ('Жим лёжа узким хватом в Смите', 'strength', 'arms', false),
    ('Разгибание рук из-за головы в нижнем блоке', 'strength', 'arms', false),
    ('Разгибание рук в верхнем блоке с канатом', 'strength', 'arms', false),
    ('Скручивания на скамье с обратным наклоном', 'strength', 'abs', true),
    ('Наклоны в стороны в нижнем блоке', 'strength', 'abs', false),
    ('Скручивания в тренажёре', 'strength', 'abs', false),
    ('Обратные скручивания', 'strength', 'abs', true),
    ('Планка', 'strength', 'abs', true);
