import { notFound } from "next/navigation";
import { requireSession } from "../../../../features/auth/session";
import { SessionPage } from "../../../../features/auth/session-sync";
import { formatWorkoutDate } from "../../../../features/workouts/details";
import { fetchWorkoutSummary } from "../../../../features/workouts/fetch-summary";
import { Badge, ButtonLink } from "../../../../shared/ui";
import { RepeatWorkoutButton } from "../../repeat-workout";
import { completedWorkout, editCompleted } from "../../sections";
import { CompletedHeader } from "./completed-header";
import { DeleteWorkoutButton } from "./delete-workout-button";
import { WorkoutResults } from "./workout-results";
import styles from "./results.module.css";

export const metadata = { title: `${completedWorkout.title} — Fitlix` };

export default async function CompletedWorkoutPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { sessionKey, csrfToken } = await requireSession();
  const { id } = await params;
  const result = await fetchWorkoutSummary(id);
  if (!result) notFound();

  return (
    <SessionPage sessionKey={sessionKey}>
      <CompletedHeader name={result.name} date={result.date} />
      <div className={styles.body}>
        <div className={styles.results}>
          <div className={styles.row}>
            <time className={styles.date} dateTime={result.date}>
              {formatWorkoutDate(result.date)}
            </time>
            <Badge className={styles.status} tone="success">
              Завершена
            </Badge>
          </div>
          <WorkoutResults exercises={result.exercises} />
        </div>
        <div className={styles.management}>
          {result.notes.trim() && (
            <aside className={styles.notes} aria-label="Заметки">
              <h2>Заметки</h2>
              <p>{result.notes}</p>
            </aside>
          )}
          <RepeatWorkoutButton
            className={styles.repeat}
            source={{
              id,
              name: result.name,
              date: result.date,
              version: result.version,
              status: result.status,
            }}
          />
          <div className={styles.recordActions}>
            <ButtonLink
              prefetch={false}
              href={editCompleted.href.replace("[id]", id)}
              variant="secondary"
            >
              Изменить
            </ButtonLink>
            <DeleteWorkoutButton
              key={id + "-" + result.version}
              id={id}
              version={result.version}
              name={result.name}
              date={result.date}
              csrfToken={csrfToken}
            />
          </div>
        </div>
      </div>
    </SessionPage>
  );
}
