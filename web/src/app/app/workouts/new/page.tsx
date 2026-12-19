import { SessionPage } from "../../../../features/auth/session-sync";
import { requireSession } from "../../../../features/auth/session";
import { WorkoutList } from "../../../../features/workouts/workout-list";
import { exercises, workout } from "../../sections";

export const metadata = { title: `${workout.title} — Fitlix` };

export default async function NewWorkout() {
  const { sessionKey } = await requireSession();
  return (
    <SessionPage sessionKey={sessionKey}>
      <WorkoutList catalogHref={`${exercises.href}?from=workout`} />
    </SessionPage>
  );
}
