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
  searchParams: Promise<{ from?: string | string[]; replace?: string | string[] }>;
}) {
  const { sessionKey, csrfToken } = await requireSession();
  const { from, replace } = await searchParams;
  const fromWorkout = from === "workout";
  const replaceId =
    fromWorkout && replace !== undefined ? (typeof replace === "string" ? replace : "") : undefined;
  const [items, initial] = await Promise.all([
    fetchExercises(),
    fromWorkout ? fetchActiveWorkout() : null,
  ]);
  const catalog = (
    <DiaryCatalog
      key={replaceId ?? (fromWorkout ? "picker" : "catalog")}
      replaceId={replaceId}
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
