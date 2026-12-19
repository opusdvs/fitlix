import { SessionPage } from "../../../../features/auth/session-sync";
import { requireSession } from "../../../../features/auth/session";
import { fetchActiveWorkout } from "../../../../features/workouts/active";
import { workout } from "../../sections";
import { WorkoutScreen } from "./workout-screen";

export const metadata = { title: `${workout.title} — Fitlix` };

export default async function NewWorkout() {
  const { sessionKey } = await requireSession();
  const active = await fetchActiveWorkout();
  return (
    <SessionPage sessionKey={sessionKey}>
      <WorkoutScreen initial={active} />
    </SessionPage>
  );
}
