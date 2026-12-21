package postgres

import (
	"context"

	"github.com/jackc/pgx/v5"
	"github.com/opusdvs/fitlix/api/internal/workouts/domain"
)

// Only explicit results are changed. An empty result removes the row.
func replaceCardio(ctx context.Context, tx pgx.Tx, workoutID int64, blocks []domain.Block) error {
	var ids []string
	var minutes, meters []*int32
	var completed []bool
	for _, block := range blocks {
		if c := block.Cardio; c != nil {
			ids = append(ids, block.ID)
			minutes = append(minutes, c.DurationMinutes)
			meters = append(meters, c.DistanceMeters)
			completed = append(completed, c.Completed)
		}
	}
	if len(ids) == 0 {
		return nil
	}
	_, err := tx.Exec(ctx, `
        MERGE INTO workouts.workout_cardio_results c
        USING unnest($2::text[], $3::integer[], $4::integer[], $5::boolean[])
              AS input(key, minutes, meters, done)
        ON c.workout_id=$1 AND c.block_id=input.key::uuid
        WHEN MATCHED AND input.minutes IS NULL AND input.meters IS NULL THEN DELETE
        WHEN MATCHED AND (c.duration_minutes, c.distance_meters, c.completed)
            IS DISTINCT FROM (input.minutes, input.meters, input.done) THEN
            UPDATE SET duration_minutes=input.minutes, distance_meters=input.meters, completed=input.done
        WHEN NOT MATCHED AND (input.minutes IS NOT NULL OR input.meters IS NOT NULL) THEN
            INSERT (workout_id, block_id, duration_minutes, distance_meters, completed)
            VALUES ($1, input.key::uuid, input.minutes, input.meters, input.done)`,
		workoutID, ids, minutes, meters, completed)
	return err
}
