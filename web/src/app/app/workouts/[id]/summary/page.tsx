import { notFound } from "next/navigation";
import { requireSession } from "../../../../../features/auth/session";
import { SessionPage } from "../../../../../features/auth/session-sync";
import { formatWorkoutDate } from "../../../../../features/workouts/details";
import { fetchWorkoutSummary } from "../../../../../features/workouts/fetch-summary";
import { RecordDetails } from "../../../../../features/workouts/personal-records";
import { describeChanges } from "../../../../../features/workouts/summary-changes";
import { WorkoutDuration } from "../../../../../features/workouts/workout-duration";
import { Badge, ButtonLink } from "../../../../../shared/ui";
import { calendar, home, summary } from "../../../sections";
import { WorkoutResults } from "../workout-results";
import styles from "../results.module.css";

export const metadata = { title: `${summary.title} — Fitlix` };

const dateLabel = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric",
  month: "long",
  timeZone: "UTC",
});
const weekday = new Intl.DateTimeFormat("ru-RU", { weekday: "short", timeZone: "UTC" });

export default async function SummaryPage({ params }: { params: Promise<{ id: string }> }) {
  const { sessionKey } = await requireSession();
  const { id } = await params;
  const result = await fetchWorkoutSummary(id);
  if (!result) notFound();

  const date = new Date(result.date);
  const label = dateLabel.format(date);
  const changes = describeChanges(result.exercises);
  return (
    <SessionPage sessionKey={sessionKey}>
      <header className={styles.header}>
        <div className={styles.meta}>
          <span>
            {weekday.format(date)}, {label}
          </span>
          <span>Дневник тренировок</span>
        </div>
        <div className={styles.row}>
          <h1>{summary.title}</h1>
          <Badge role="status" tone="success">
            Сохранено
          </Badge>
        </div>
      </header>
      <div className={styles.body}>
        <div className={styles.results}>
          <WorkoutDuration startedAt={result.startedAt} seconds={result.durationSeconds}>
            <div className={styles.row}>
              <strong>{result.name.trim() || "Без названия"}</strong>
              <time dateTime={result.date} title={formatWorkoutDate(result.date)}>
                {label}
              </time>
            </div>
          </WorkoutDuration>
          <WorkoutResults result={result} comparisonDate={result.date} />
        </div>
        <aside className={changes ? styles.card : styles.actions}>
          <RecordDetails result={result} />
          {changes && (
            <>
              <h2>Что изменилось</h2>
              <p>{changes}</p>
            </>
          )}
          {result.isFirstWorkout && !changes && (
            <div className={styles.hint}>
              <span>Первая запись</span>
              <p>При следующем выполнении вы увидите прошлые результаты.</p>
            </div>
          )}
          <ButtonLink className={styles.calendar} href={calendar.href}>
            Открыть календарь
          </ButtonLink>
          <ButtonLink className={styles.home} href={home.href} variant="secondary">
            На главную
          </ButtonLink>
        </aside>
      </div>
    </SessionPage>
  );
}
