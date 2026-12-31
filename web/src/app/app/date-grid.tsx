"use client";

import Link from "next/link";
import { Days, MonthDays } from "./calendar-days";
import { useCalendar, useCalendarRevision } from "../../features/calendar/calendar";
import { calendarTotal, type Counts } from "../../features/calendar/labels";
import { useWorkoutCalendar } from "../../features/calendar/use-workout-calendar";
import { useCalendarWorkout } from "../../features/workouts/workout";
import type { WorkoutOverview } from "../../features/workouts/overview";
import { ErrorState, SkeletonCard } from "../../shared/ui";
import { DayWorkouts } from "./calendar/day-workouts";
import { CalendarWorkoutCard } from "./calendar/calendar-workout-card";
import CalendarLoading from "./calendar/loading";
import { calendar } from "./sections";
import { emptyDayDescription, localDateKey, weekDays, weekRange } from "./dates";
import styles from "./date-grid.module.css";

function recordsByDate<T extends Counts & { date: string }>(days?: T[]) {
  return days && new Map(days.map((day) => [day.date, day]));
}

export function WeekOverview({
  today,
  overview,
}: {
  today: Date;
  overview?: Pick<WorkoutOverview, "week" | "lastCompletedId">;
}) {
  const days = weekDays(today);
  const records = recordsByDate(overview?.week.days);
  const empty = overview?.lastCompletedId ? "На этой неделе нет тренировок" : "Нет тренировок";

  return (
    <section className={styles.week} aria-label="Текущая неделя">
      <div className={styles.summary}>
        <h2>{overview ? calendarTotal(overview.week, empty) : "Текущая неделя"}</h2>
        <span>{weekRange(days)}</span>
      </div>
      <Days days={days} today={today} records={records} />
      <Link href={calendar.href} className={styles.open}>
        Открыть календарь
      </Link>
    </section>
  );
}

export function MonthOverview({ csrfToken }: { csrfToken: string }) {
  const month = useCalendar();
  const active = useCalendarWorkout();
  const date = month && localDateKey(month.selected);
  const revision = useCalendarRevision();
  const { result, retry } = useWorkoutCalendar(date && date.slice(0, 7), revision);
  if (!month || !date) return <CalendarLoading />;
  const { today, selected } = month;
  const loading = result === null;
  const data = result === "unavailable" ? null : result;
  const records = recordsByDate(data?.days);
  const day = records?.get(date);
  const activeDate = active?.record.date;
  const activeMonth = activeDate?.slice(0, 7) === date.slice(0, 7);

  return (
    <>
      <section className={styles.month} aria-labelledby="calendar-month">
        <MonthDays
          id="calendar-month"
          today={today}
          selection={month}
          records={records}
          activeDate={activeDate}
        />
        <div
          className={styles.total}
          role="status"
          aria-label={loading ? "Загрузка календаря" : undefined}
          aria-busy={loading}
        >
          <span>За месяц</span>
          {loading ? (
            <span className={styles.placeholder} aria-hidden="true" />
          ) : (
            <strong>
              {data
                ? calendarTotal(data, activeMonth ? "1 активная тренировка" : undefined)
                : "Нет данных"}
            </strong>
          )}
        </div>
      </section>
      <div className={styles.agenda}>
        {result === "unavailable" ? (
          <ErrorState title="Не удалось загрузить тренировки" onRetry={retry} />
        ) : data ? (
          <DayWorkouts
            key={date}
            csrfToken={csrfToken}
            workouts={day?.workouts ?? []}
            activeDate={activeDate}
            emptyDescription={
              day || date === activeDate
                ? undefined
                : emptyDayDescription(selected, today, data, activeMonth)
            }
            selected={selected}
            today={today}
          />
        ) : (
          <SkeletonCard />
        )}
        {active && <CalendarWorkoutCard active={active} />}
      </div>
    </>
  );
}
