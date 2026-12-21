-- +goose Up
-- Keep the source blocks and goals intact until the recording is resolved.
ALTER TABLE workouts.workouts
    ADD COLUMN active_workout_id bigint,
    ADD UNIQUE (owner_id, id),
    ADD FOREIGN KEY (owner_id, active_workout_id)
        REFERENCES workouts.workouts(owner_id, id) DEFERRABLE INITIALLY DEFERRED,
    DROP CONSTRAINT workouts_status_check,
    ADD CONSTRAINT workouts_status_check CHECK (
        (status IN ('planned', 'started_plan') AND started_at IS NULL AND utc_offset_minutes IS NULL)
        OR
        (status IN ('active', 'completed') AND started_at IS NOT NULL AND utc_offset_minutes IS NOT NULL)
    ),
    ADD CONSTRAINT workouts_plan_link_check CHECK (
        (status = 'started_plan') = (active_workout_id IS NOT NULL)
        AND active_workout_id IS DISTINCT FROM id
    );

CREATE UNIQUE INDEX workouts_active_plan ON workouts.workouts (active_workout_id)
    WHERE active_workout_id IS NOT NULL;

GRANT UPDATE (active_workout_id), INSERT (name, notes) ON workouts.workouts TO fitlix_runtime;

-- Older API builds can also cancel or complete a recording after a rollback.
-- Resolve the link before the deferred FK check, even for those writes.
-- +goose StatementBegin
CREATE FUNCTION workouts.release_started_plan() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        UPDATE workouts.workouts
        SET status = 'planned', active_workout_id = NULL, version = version + 1
        WHERE owner_id = OLD.owner_id AND active_workout_id = OLD.id;
    ELSIF NEW.status = 'completed' THEN
        DELETE FROM workouts.workouts
        WHERE owner_id = OLD.owner_id AND active_workout_id = OLD.id;
    END IF;
    RETURN NULL;
END;
$$;
-- +goose StatementEnd

CREATE TRIGGER release_started_plan
    AFTER DELETE OR UPDATE OF status ON workouts.workouts
    FOR EACH ROW WHEN (OLD.status = 'active')
    EXECUTE FUNCTION workouts.release_started_plan();
