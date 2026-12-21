-- +goose Up
ALTER TABLE workouts.workouts ADD COLUMN plan_request_id uuid;
CREATE UNIQUE INDEX workouts_plan_request ON workouts.workouts (owner_id, plan_request_id)
    WHERE plan_request_id IS NOT NULL;

-- Only this insert path supplies a planned status. Direct inserts still start a workout.
CREATE VIEW workouts.plans AS
    SELECT id, owner_id, plan_request_id, workout_date, name, notes, version, status
    FROM workouts.workouts
    WHERE status = 'planned' AND plan_request_id IS NOT NULL
    WITH CHECK OPTION;
ALTER VIEW workouts.plans ALTER COLUMN status SET DEFAULT 'planned';

REVOKE INSERT, UPDATE, DELETE ON workouts.plans FROM fitlix_runtime;
GRANT INSERT (owner_id, plan_request_id, workout_date, name, notes)
    ON workouts.plans TO fitlix_runtime;
