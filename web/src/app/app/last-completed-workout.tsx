import { exerciseCountLabel } from "../../features/calendar/labels";
import { formatWorkoutDate, recordName } from "../../features/workouts/details";
import {
  completedMetrics,
  overviewMetrics,
  type OverviewCompleted,
} from "../../features/workouts/overview";
import { exerciseLabels } from "../../features/workouts/summary";
import { ButtonLink } from "../../shared/ui";
import { longDate } from "./dates";
import { OverviewCard } from "./overview-card";
import { RepeatWorkoutButton } from "./repeat-workout";
import { completedWorkout } from "./sections";
import styles from "./last-completed-workout.module.css";

type Props = { record: OverviewCompleted; onRefresh: () => void };

export function LastCompletedWorkout({ record, onRefresh }: Props) {
  const { id, version, name, date, exercises } = record;
  return (
    <div className={styles.last}>
      <OverviewCard
        title="Последняя тренировка"
        date={date}
        heading={<h3>{recordName(record)}</h3>}
        exercises={exercises}
        formatMetric={overviewMetrics}
        labels={exerciseLabels(exercises)}
      >
        <RepeatWorkoutButton
          variant="highlight"
          source={{ id, version, name, date, status: "completed" }}
          onRefresh={onRefresh}
        />
      </OverviewCard>
      <ButtonLink
        className={styles.details}
        href={completedWorkout.href.replace("[id]", id)}
        prefetch={false}
      >
        Подробнее о тренировке
      </ButtonLink>
    </div>
  );
}

export function PreviousWorkoutCard({ record }: { record: OverviewCompleted }) {
  const { id, date, exercises } = record;
  const labels = exerciseLabels(exercises);
  return (
    <section className={styles.previous} aria-label="Последняя тренировка">
      <h2>
        <time dateTime={date} title={formatWorkoutDate(date)}>
          {longDate(new Date(date + "T00:00:00"))}
        </time>
      </h2>
      <div className={styles.row}>
        <span>{recordName(record)}</span>
        <span>{exerciseCountLabel(exercises.length)}</span>
      </div>
      <ul aria-label="Результаты упражнений">
        {exercises.map((exercise, index) => (
          <li key={exercise.position} className={styles.row}>
            <span>{labels[index]}</span>
            <span>{completedMetrics(exercise)}</span>
          </li>
        ))}
      </ul>
      <ButtonLink
        className={styles.details}
        href={completedWorkout.href.replace("[id]", id)}
        prefetch={false}
      >
        Открыть запись
      </ButtonLink>
    </section>
  );
}
