import { SessionPage } from "../../../features/auth/session-sync";
import { requireSession } from "../../../features/auth/session";
import { fetchExercises } from "../../../features/exercises/catalog";
import { DiaryCatalog } from "./diary-catalog";
import { ButtonLink } from "../../../shared/ui";
import { exercises, workout } from "../sections";
import styles from "./catalog.module.css";

export const metadata = { title: `${exercises.title} — Fitlix` };

export default async function Exercises({
  searchParams,
}: {
  searchParams: Promise<{ from?: string | string[] }>;
}) {
  const { sessionKey, csrfToken } = await requireSession();
  const items = await fetchExercises();
  const fromWorkout = (await searchParams).from === "workout";
  return (
    <SessionPage sessionKey={sessionKey}>
      <div className={styles.catalog}>
        <DiaryCatalog
          key={fromWorkout ? "picker" : "catalog"}
          items={items}
          csrfToken={csrfToken}
          fromWorkout={fromWorkout}
        />
        <ButtonLink href={workout.href} variant="secondary">
          Вернуться к тренировке
        </ButtonLink>
      </div>
    </SessionPage>
  );
}
