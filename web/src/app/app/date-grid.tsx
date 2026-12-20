"use client";

import Link from "next/link";
import { useRef, type KeyboardEvent } from "react";
import { useCalendar } from "../../features/calendar/calendar";
import { DayCell, EmptyState, SkeletonCard } from "../../shared/ui";
import { calendar } from "./sections";
import { StartWorkoutButton } from "./start-workout";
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

const fullDate = new Intl.DateTimeFormat("ru-RU", { dateStyle: "full" });
const dayOffsets: Record<string, number> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -7,
  ArrowDown: 7,
};

function Days({
  days,
  today,
  selection,
}: {
  days: Date[];
  today: Date;
  selection?: { selected: Date; select: (date: Date) => void };
}) {
  const grid = useRef<HTMLDivElement>(null);

  function moveFocus(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const offset = dayOffsets[event.key];
    if (!offset || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    grid.current?.querySelectorAll("button")[index + offset]?.focus();
  }

  return (
    <div className={styles.days} ref={grid}>
      {weekdays.map((name) => (
        <span key={name} aria-hidden="true">
          {name}
        </span>
      ))}
      {days.map((date, index) => {
        const key = localDateKey(date);
        const selected = selection?.selected.getTime() === date.getTime();
        const future = !!selection && date > today;
        const label = selection ? fullDate.format(date) : longDate(date);
        const props = selection
          ? {
              tabIndex: selected ? 0 : -1,
              onClick: () => selection.select(date),
              onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => moveFocus(event, index),
            }
          : { dateTime: key };
        return (
          <DayCell
            key={key}
            {...props}
            aria-label={`${label}, ${future ? "будущая дата, " : ""}нет тренировок`}
            today={date.getTime() === today.getTime()}
            future={future}
            selected={selected}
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
  const month = useCalendar();
  if (!month) return <SkeletonCard rows={5} />;
  const { today, selected, move } = month;
  const future = selected > today;

  return (
    <>
      <section className={styles.month} aria-labelledby="calendar-month">
        <div className={styles.navigation}>
          <button type="button" aria-label="Предыдущий месяц" onClick={() => move(-1)} />
          <h2 id="calendar-month" aria-live="polite">
            {monthYear(selected)}
          </h2>
          <button type="button" aria-label="Следующий месяц" onClick={() => move(1)} />
        </div>
        <Days days={monthDays(selected)} today={today} selection={month} />
        <div className={styles.total}>
          <span>За месяц</span>
          <strong>Нет тренировок</strong>
        </div>
      </section>
      <EmptyState
        title={longDate(selected)}
        description={
          future
            ? "Это будущая дата. Результаты можно записать за сегодня или прошедший день."
            : "В этом месяце пока нет тренировок."
        }
        action={
          !future && (
            <StartWorkoutButton>
              {selected < today ? "Начать сегодня" : "Начать тренировку"}
            </StartWorkoutButton>
          )
        }
      />
    </>
  );
}
