-- +goose Up
-- Snapshot all original blocks, even skipped ones. A conflicting draft can
-- restore a deleted block or set by UUID until the recording is resolved.
CREATE TABLE workouts.repeat_blocks (
    workout_id bigint NOT NULL REFERENCES workouts.workouts(id) ON DELETE CASCADE,
    block_id uuid NOT NULL,
    exercise_id bigint NOT NULL CHECK (exercise_id > 0),
    duration_minutes integer CHECK (duration_minutes > 0),
    distance_meters integer CHECK (distance_meters > 0),
    CHECK (distance_meters IS NULL OR duration_minutes IS NOT NULL),
    PRIMARY KEY (workout_id, block_id)
);

CREATE TABLE workouts.repeat_sets (
    workout_id bigint NOT NULL,
    block_id uuid NOT NULL,
    set_id uuid NOT NULL,
    weight_grams integer CHECK (weight_grams >= 0),
    reps integer NOT NULL CHECK (reps > 0),
    PRIMARY KEY (workout_id, block_id, set_id),
    FOREIGN KEY (workout_id, block_id)
        REFERENCES workouts.repeat_blocks(workout_id, block_id) ON DELETE CASCADE
);

REVOKE UPDATE ON workouts.repeat_blocks, workouts.repeat_sets FROM fitlix_runtime;

-- Only the exact source version is trustworthy. For a legacy repeat whose
-- source is gone, reserve existing blocks without copying any current values.
-- +goose StatementBegin
CREATE FUNCTION workouts.capture_repeat_results(recording_id bigint) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
    source_id bigint;
BEGIN
    SELECT original.id INTO source_id
    FROM workouts.workouts w
    LEFT JOIN workouts.workouts original ON original.id=w.source_workout_id
        AND original.owner_id=w.owner_id AND original.version=w.source_workout_version
        AND original.status='completed'
    WHERE w.id=recording_id AND w.status='active' AND w.source_workout_id IS NOT NULL;
    IF NOT FOUND THEN
        RETURN;
    END IF;

    INSERT INTO workouts.repeat_blocks (workout_id, block_id, exercise_id, duration_minutes, distance_meters)
    SELECT recording_id, b.id, b.exercise_id, c.duration_minutes, c.distance_meters
    FROM workouts.workout_exercises b
    LEFT JOIN workouts.workout_cardio_results c
        ON c.workout_id=source_id AND c.block_id=b.id AND c.completed
    WHERE b.workout_id=coalesce(source_id, recording_id);

    INSERT INTO workouts.repeat_sets (workout_id, block_id, set_id, weight_grams, reps)
    SELECT recording_id, block_id, id, weight_grams, reps
    FROM workouts.workout_sets WHERE workout_id=source_id AND completed;
END;
$$;
-- +goose StatementEnd

-- Older API builds can start and complete repeats during a rollout too.
-- +goose StatementBegin
CREATE FUNCTION workouts.track_repeat_results() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP='INSERT' THEN
        PERFORM workouts.capture_repeat_results(NEW.id);
    ELSIF NEW.status='completed' THEN
        DELETE FROM workouts.repeat_blocks WHERE workout_id=NEW.id;
    END IF;
    RETURN NULL;
END;
$$;
-- +goose StatementEnd

CREATE TRIGGER track_repeat_results
    AFTER INSERT OR UPDATE OF status ON workouts.workouts
    FOR EACH ROW WHEN (NEW.source_workout_id IS NOT NULL)
    EXECUTE FUNCTION workouts.track_repeat_results();

SELECT workouts.capture_repeat_results(id) FROM workouts.workouts
WHERE status='active' AND source_workout_id IS NOT NULL;
