"use client";

import { useId } from "react";
import { useCalendar } from "../../../features/calendar/calendar";
import { formatWorkoutDate, previousDate } from "../../../features/workouts/details";
import { setLabels } from "../../../features/workouts/sets";
import type { useCalendarWorkout } from "../../../features/workouts/workout";
import { WorkoutClock } from "../../../features/workouts/workout-clock";
import { ButtonLink } from "../../../shared/ui";
import { workout, workoutTitle } from "../sections";
import styles from "./calendar-workout-card.module.css";

export function CalendarWorkoutCard({
  active,
}: {
  active: NonNullable<ReturnType<typeof useCalendarWorkout>>;
}) {
  const titleId = useId();
  const calendar = useCalendar();
  if (!calendar) return null;
  const { record, next } = active;
  const { date, startedAt, exercises } = record;
  const timed = date === startedAt.slice(0, 10);
  const title = workoutTitle(
    record.name,
    exercises.map((item) => item.name),
  );
  const total = exercises.reduce((sum, item) => sum + item.setCount, 0);
  const done = exercises.reduce((sum, item) => sum + item.completedSetCount, 0);
  const upcoming = next
    ? exercises[next.blockIndex]
    : exercises.find((item) =>
        item.type === "cardio" ? !item.cardioCompleted : item.completedSetCount < item.setCount,
      );
  const day =
    date.slice(0, 4) === String(calendar.today.getFullYear())
      ? previousDate(date, "long")
      : formatWorkoutDate(date);
  return (
    <section className={styles.card} aria-label="Активная тренировка">
      <div className={styles.status}>
        <span>{timed ? "Тренировка идёт" : "Запись задним числом"}</span>
        <WorkoutClock compact date={date} startedAt={startedAt} />
      </div>
      <h2 id={titleId}>{title}</h2>
      <div className={styles.detail}>
        <time dateTime={date}>{day}</time>
        {timed && `, ${startedAt.slice(11, 16)}`}
        {total > 0 && ` · ${done} из ${total} ${setLabels(total).unit}`}
      </div>
      {(upcoming || total > 0) && (
        <div className={styles.progress}>
          {upcoming && (
            <div>
              {upcoming.name}
              {next?.setId && ` · подход ${next.number}`}
            </div>
          )}
          {total > 0 && (
            <div
              className={styles.track}
              style={{ gap: `min(var(--space-4), ${25 / total}%)` }}
              aria-hidden="true"
            >
              {Array.from({ length: total }, (_, index) => (
                <span key={index} data-done={index < done} />
              ))}
            </div>
          )}
        </div>
      )}
      <ButtonLink
        variant="highlight"
        href={workout.href}
        prefetch={false}
        aria-describedby={titleId}
        onClick={() => calendar.resume(record.id)}
      >
        Продолжить
      </ButtonLink>
    </section>
  );
}
