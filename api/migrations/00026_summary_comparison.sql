-- +goose Up
-- A saved repeat still needs the original hints. Its foreign keys handle
-- cancellation, deletion of the repeat and account deletion.
CREATE OR REPLACE TRIGGER track_repeat_results
    AFTER INSERT ON workouts.workouts
    FOR EACH ROW WHEN (NEW.source_workout_id IS NOT NULL)
    EXECUTE FUNCTION workouts.track_repeat_results();

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION workouts.track_repeat_results() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    PERFORM workouts.capture_repeat_results(NEW.id);
    RETURN NULL;
END;
$$;
-- +goose StatementEnd

-- Recover only the version selected at start. Reserve the blocks of a
-- legacy repeat with an unavailable source so history cannot replace it.
WITH sources AS (
    SELECT w.id, original.id AS source_id
    FROM workouts.workouts w
    LEFT JOIN workouts.workouts original ON original.id=w.source_workout_id
        AND original.owner_id=w.owner_id AND original.version=w.source_workout_version
        AND original.status='completed'
    WHERE w.status='completed' AND w.source_workout_id IS NOT NULL
), blocks AS (
    INSERT INTO workouts.repeat_blocks (workout_id, block_id, exercise_id, duration_minutes, distance_meters)
    SELECT r.id, b.id, b.exercise_id, c.duration_minutes, c.distance_meters
    FROM sources r
    JOIN workouts.workout_exercises b ON b.workout_id=coalesce(r.source_id, r.id)
    LEFT JOIN workouts.workout_cardio_results c
        ON c.workout_id=r.source_id AND c.block_id=b.id AND c.completed
    RETURNING workout_id, block_id
)
INSERT INTO workouts.repeat_sets (workout_id, block_id, set_id, weight_grams, reps)
SELECT b.workout_id, b.block_id, s.id, s.weight_grams, s.reps
FROM blocks b
JOIN sources r ON r.id=b.workout_id
JOIN workouts.workout_sets s ON s.workout_id=r.source_id AND s.block_id=b.block_id AND s.completed;
