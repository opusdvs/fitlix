"use client";

import Link from "next/link";
import { ButtonLink, DayCell, EmptyState, SkeletonCard } from "../../shared/ui";
import { calendar, workout } from "./sections";
import {
  localDateKey,
  longDate,
  mondayIndex,
  monthDays,
  monthYear,
  weekdays,
  weekDays,
  weekRange,
} from "./dates";
import { useToday } from "./use-today";
import styles from "./date-grid.module.css";

function Days({
  days,
  today,
  selected = false,
}: {
  days: Date[];
  today: Date;
  selected?: boolean;
}) {
  return (
    <div className={styles.days}>
      {weekdays.map((name) => (
        <span key={name} aria-hidden="true">
          {name}
        </span>
      ))}
      {days.map((date, index) => {
        const current = date.getTime() === today.getTime();
        const key = localDateKey(date);
        return (
          <DayCell
            key={key}
            dateTime={key}
            aria-label={`${longDate(date)}, нет тренировок`}
            today={current}
            selected={selected && current}
            style={index === 0 ? { gridColumnStart: mondayIndex(date) + 1 } : undefined}
          >
            {date.getDate()}
          </DayCell>
        );
      })}
    </div>
  );
}

export function WeekOverview() {
  const today = useToday();
  if (!today) return <SkeletonCard />;
  const days = weekDays(today);

  return (
    <section className={styles.week} aria-label="Текущая неделя">
      <div className={styles.summary}>
        <h2>Нет тренировок</h2>
        <span>{weekRange(days)}</span>
      </div>
      <Days days={days} today={today} />
      <Link href={calendar.href} className={styles.open}>
        Открыть календарь
      </Link>
    </section>
  );
}

export function MonthOverview() {
  const today = useToday();
  if (!today) return <SkeletonCard rows={5} />;

  return (
    <>
      <section className={styles.month} aria-label="Текущий месяц">
        <h2>{monthYear(today)}</h2>
        <Days days={monthDays(today)} today={today} selected />
        <div className={styles.total}>
          <span>За месяц</span>
          <strong>Нет тренировок</strong>
        </div>
      </section>
      <EmptyState
        title={longDate(today)}
        description="В этом месяце пока нет тренировок."
        action={<ButtonLink href={workout.href}>Начать тренировку</ButtonLink>}
      />
    </>
  );
}
