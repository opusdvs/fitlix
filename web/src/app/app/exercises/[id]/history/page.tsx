import { notFound } from "next/navigation";
import { Fragment } from "react";
import { requireSession } from "../../../../../features/auth/session";
import { SessionPage } from "../../../../../features/auth/session-sync";
import type { Exercise } from "../../../../../features/exercises/api";
import { formatWorkoutDate } from "../../../../../features/workouts/details";
import {
  fetchExerciseHistory,
  type HistoryWorkout,
} from "../../../../../features/workouts/fetch-history";
import { ResultMetrics } from "../../../../../features/workouts/result-metrics";
import { setLabels } from "../../../../../features/workouts/sets";
import { Badge, ButtonLink, EmptyState } from "../../../../../shared/ui";
import { completedWorkout, exerciseHistory } from "../../../sections";
import { StartWorkoutButton } from "../../../start-workout";
import { ComparisonCard } from "./comparison-card";
import { HistoryActions } from "./history-actions";
import styles from "./history.module.css";

export const metadata = { title: `${exerciseHistory.title} — Fitlix` };

function WorkoutCard({ workout, exercise }: { workout: HistoryWorkout; exercise: Exercise }) {
  const { id, date, name, results } = workout;
  const day = formatWorkoutDate(date);
  const title = name.trim() || "Без названия";
  const count = results.reduce((sum, block) => sum + ("sets" in block ? block.sets.length : 0), 0);
  const repeated = results.length > 1;
  return (
    <li className={styles.card}>
      <div className={styles.title}>
        <time dateTime={date}>{day}</time>
        <Badge tone="success">{count ? `${count} ${setLabels(count).label}` : "Кардио"}</Badge>
      </div>
      <span>{title}</span>
      {results.map((block) => (
        <Fragment key={block.position}>
          {repeated && <span className={styles.position}>Позиция {block.position}</span>}
          <ResultMetrics
            result={block}
            label={
              `${exercise.name}, ${title}, ${day}` + (repeated ? `, позиция ${block.position}` : "")
            }
            bodyweight={exercise.type === "strength" && exercise.isBodyweight}
          />
        </Fragment>
      ))}
      <ButtonLink
        variant="secondary"
        prefetch={false}
        href={completedWorkout.href.replace("[id]", id)}
        aria-label={`Открыть тренировку «${title}» за ${day}`}
      >
        Открыть тренировку
      </ButtonLink>
    </li>
  );
}

export default async function HistoryPage({ params }: { params: Promise<{ id: string }> }) {
  const { sessionKey } = await requireSession();
  const { id } = await params;
  const history = await fetchExerciseHistory(id);
  if (!history) notFound();

  const { exercise, workouts } = history;
  return (
    <SessionPage sessionKey={sessionKey}>
      <div className={styles.history}>
        <div className={styles.title}>
          <h2>{exercise.name}</h2>
          <Badge tone="success">
            {exercise.type === "cardio" ? "Кардио" : exercise.isBodyweight ? "Свой вес" : "Силовое"}
          </Badge>
        </div>
        {workouts.length === 0 ? (
          <EmptyState
            title="Пока нет завершённых тренировок с этим упражнением"
            description={
              exercise.type === "cardio"
                ? "Укажите время и отметьте выполнение упражнения. Результаты появятся здесь после завершения тренировки."
                : "Отметьте хотя бы один выполненный подход. Результаты появятся здесь после завершения тренировки."
            }
            action={<StartWorkoutButton />}
          />
        ) : (
          <ol className={styles.list} aria-label="Завершённые тренировки">
            {workouts.map((workout) => (
              <WorkoutCard key={workout.id} workout={workout} exercise={exercise} />
            ))}
          </ol>
        )}
      </div>
      <HistoryActions>
        {workouts.length > 0 && (
          <ComparisonCard
            key={`${id}-${workouts[0].id}`}
            exerciseId={id}
            workoutId={workouts[0].id}
          />
        )}
      </HistoryActions>
    </SessionPage>
  );
}
