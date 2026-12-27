import { SessionPage } from "../../../features/auth/session-sync";
import { requireSession } from "../../../features/auth/session";
import { fetchExercises } from "../../../features/exercises/catalog";
import { fetchActiveWorkout } from "../../../features/workouts/active";
import { WorkoutEntry } from "../../../features/workouts/workout";
import { DiaryCatalog } from "./diary-catalog";
import { ButtonLink } from "../../../shared/ui";
import { exercises, workout } from "../sections";
import styles from "./catalog.module.css";

export const metadata = { title: `${exercises.title} — Fitlix` };

export default async function Exercises({
  searchParams,
}: {
  searchParams: Promise<{
    from?: string | string[];
    workout?: string | string[];
    replace?: string | string[];
  }>;
}) {
  const { sessionKey, csrfToken } = await requireSession();
  const { from, workout: workoutId, replace } = await searchParams;
  const fromWorkout = from === "workout";
  const [items, initial] = await Promise.all([
    fetchExercises(),
    fromWorkout ? fetchActiveWorkout() : null,
  ]);
  // Repeated workouts reuse block IDs. A replacement link belongs to one workout only.
  const replacement =
    fromWorkout && replace !== undefined
      ? {
          workoutId: typeof workoutId === "string" ? workoutId : "",
          blockId: typeof replace === "string" ? replace : "",
        }
      : undefined;
  const catalog = (
    <DiaryCatalog
      key={
        replacement
          ? `${replacement.workoutId}/${replacement.blockId}`
          : fromWorkout
            ? "picker"
            : "catalog"
      }
      replacement={replacement}
      initial={initial}
      items={items}
      csrfToken={csrfToken}
      fromWorkout={fromWorkout}
    />
  );
  return (
    <SessionPage sessionKey={sessionKey}>
      <div className={fromWorkout ? styles.picker : styles.catalog}>
        {fromWorkout ? <WorkoutEntry initial={initial}>{catalog}</WorkoutEntry> : catalog}
        {!fromWorkout && (
          <ButtonLink href={workout.href} variant="secondary">
            Вернуться к тренировке
          </ButtonLink>
        )}
      </div>
    </SessionPage>
  );
}
