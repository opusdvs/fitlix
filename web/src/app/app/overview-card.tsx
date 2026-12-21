import { useId, type ReactNode } from "react";
import { formatWorkoutDate, previousDate } from "../../features/workouts/details";
import styles from "./overview-card.module.css";

type Props<T> = {
  title: string;
  date: string;
  heading: ReactNode;
  exercises: T[];
  formatMetric: (exercise: T) => string;
  compact?: boolean;
  labels?: string[];
  children: ReactNode;
};

export function OverviewCard<T extends { name: string }>({
  title,
  date,
  heading,
  exercises,
  formatMetric,
  compact,
  labels,
  children,
}: Props<T>) {
  const titleId = useId();
  return (
    <section className={styles.card} data-compact={compact} aria-labelledby={titleId}>
      <div className={styles.header}>
        <h2 id={titleId}>{title}</h2>
        <time dateTime={date} title={formatWorkoutDate(date)}>
          {previousDate(date, "short")}
        </time>
      </div>
      {heading}
      {exercises.length ? (
        <ul aria-label="Упражнения">
          {exercises.map((exercise, index) => {
            const metric = formatMetric(exercise);
            return (
              <li key={index}>
                <span>{labels?.[index] ?? exercise.name}</span>
                {metric && <span className={styles.metric}>{metric}</span>}
              </li>
            );
          })}
        </ul>
      ) : (
        <p>Упражнения пока не добавлены</p>
      )}
      {children}
    </section>
  );
}
