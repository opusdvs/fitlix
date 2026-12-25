"use client";

import Link from "next/link";
import { useRef, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import { useCalendar, useCalendarRevision } from "../../features/calendar/calendar";
import { calendarTotal, dayRecords, type Counts } from "../../features/calendar/labels";
import { useWorkoutCalendar } from "../../features/calendar/use-workout-calendar";
import type { WorkoutOverview } from "../../features/workouts/overview";
import { DayCell, ErrorState, SkeletonCard } from "../../shared/ui";
import { DayWorkouts } from "./calendar/day-workouts";
import CalendarLoading from "./calendar/loading";
import { calendar } from "./sections";
import {
  emptyDayDescription,
  localDateKey,
  longDate,
  mondayIndex,
  monthDays,
  monthYear,
  weekdays,
  weekDays,
  weekRange,
} from "./dates";
import styles from "./date-grid.module.css";

const fullDate = new Intl.DateTimeFormat("ru-RU", { dateStyle: "full" });

function recordsByDate<T extends Counts & { date: string }>(days?: T[]) {
  return days && new Map(days.map((day) => [day.date, day]));
}

const dayOffsets: Record<string, number> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -7,
  ArrowDown: 7,
};

function useMonthSwipe(move?: (offset: -1 | 1) => void) {
  const start = useRef<{ id: number; x: number; y: number } | null>(null);
  const suppressClick = useRef(false);
  if (!move) return;

  return {
    onPointerDown(event: PointerEvent) {
      suppressClick.current = false;
      start.current =
        event.pointerType === "touch" &&
        event.isPrimary &&
        window.matchMedia("(width < 1024px)").matches
          ? { id: event.pointerId, x: event.clientX, y: event.clientY }
          : null;
    },
    onPointerCancel(event: PointerEvent) {
      // The browser takes over vertical scrolling before pointerup.
      if (start.current?.id !== event.pointerId) return;
      suppressClick.current = true;
      start.current = null;
    },
    onPointerUp(event: PointerEvent) {
      const from = start.current;
      start.current = null;
      if (!from || event.pointerId !== from.id) return;
      const dx = event.clientX - from.x;
      const dy = event.clientY - from.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 44) return;
      suppressClick.current = true;
      if (Math.abs(dx) <= Math.abs(dy)) return;
      move(dx < 0 ? 1 : -1);
    },
    onClickCapture(event: MouseEvent) {
      if (!suppressClick.current || !event.detail) return;
      suppressClick.current = false;
      event.stopPropagation();
    },
  };
}

function Days({
  days,
  today,
  selection,
  records,
}: {
  days: Date[];
  today: Date;
  selection?: { selected: Date; select: (date: Date) => void; move: (offset: -1 | 1) => void };
  records?: ReadonlyMap<string, Counts>;
}) {
  const grid = useRef<HTMLDivElement>(null);
  const swipe = useMonthSwipe(selection?.move);

  function moveFocus(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const offset = dayOffsets[event.key];
    if (!offset || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    grid.current?.querySelectorAll("button")[index + offset]?.focus();
  }

  return (
    <div className={styles.days} ref={grid} {...swipe}>
      {weekdays.map((name) => (
        <span key={name} aria-hidden="true">
          {name}
        </span>
      ))}
      {days.map((date, index) => {
        const key = localDateKey(date);
        const selected = selection?.selected.getTime() === date.getTime();
        const future = !!selection && date > today;
        const record = records?.get(key);
        const label = [selection ? fullDate.format(date) : longDate(date)];
        if (future) label.push("будущая дата");
        if (records) label.push(dayRecords(record));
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
            aria-label={label.join(", ")}
            marked={!!record?.completedCount}
            planned={!!record?.plannedCount}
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
  const date = month && localDateKey(month.selected);
  const revision = useCalendarRevision();
  const { result, retry } = useWorkoutCalendar(date && date.slice(0, 7), revision);
  if (!month || !date) return <CalendarLoading />;
  const { today, selected, move } = month;
  const loading = result === null;
  const data = result === "unavailable" ? null : result;
  const records = recordsByDate(data?.days);
  const day = records?.get(date);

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
        <Days days={monthDays(selected)} today={today} selection={month} records={records} />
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
            <strong>{data ? calendarTotal(data) : "Нет данных"}</strong>
          )}
        </div>
      </section>
      {result === "unavailable" ? (
        <ErrorState title="Не удалось загрузить тренировки" onRetry={retry} />
      ) : data ? (
        <DayWorkouts
          key={date}
          csrfToken={csrfToken}
          workouts={day?.workouts ?? []}
          emptyDescription={day ? undefined : emptyDayDescription(selected, today, data)}
          selected={selected}
          today={today}
        />
      ) : (
        <SkeletonCard />
      )}
    </>
  );
}
