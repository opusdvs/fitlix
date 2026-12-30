"use client";

import Link from "next/link";
import { useRef, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import { dayRecords, type Counts } from "../../features/calendar/labels";
import { DayCell } from "../../shared/ui";
import { localDateKey, longDate, mondayIndex, monthDays, monthYear, weekdays } from "./dates";
import { calendar } from "./sections";
import styles from "./date-grid.module.css";

type Selection = {
  selected: Date;
  select: (date: Date) => void;
  move: (offset: -1 | 1) => void;
  earliest?: Date;
};

const fullDate = new Intl.DateTimeFormat("ru-RU", { dateStyle: "full" });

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

export function Days({
  days,
  today,
  selection,
  records,
}: {
  days: Date[];
  today: Date;
  selection?: Selection;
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
        const props = {
          "aria-label": label.join(", "),
          marked: !!record?.completedCount,
          planned: !!record?.plannedCount,
          today: date.getTime() === today.getTime(),
        };
        if (!selection) {
          return (
            <Link key={key} href={`${calendar.href}?date=${key}`} prefetch={false}>
              <DayCell {...props} dateTime={key}>
                {date.getDate()}
              </DayCell>
            </Link>
          );
        }
        return (
          <DayCell
            key={key}
            {...props}
            disabled={selection.earliest && date < selection.earliest}
            tabIndex={selected ? 0 : -1}
            onClick={() => selection.select(date)}
            onKeyDown={(event) => moveFocus(event, index)}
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

export function MonthDays({
  id,
  today,
  selection,
  records,
}: {
  id: string;
  today: Date;
  selection: Selection;
  records?: ReadonlyMap<string, Counts>;
}) {
  const { selected, move, earliest } = selection;
  const days = monthDays(selected);
  return (
    <>
      <div className={styles.navigation}>
        <button
          type="button"
          aria-label="Предыдущий месяц"
          disabled={earliest && days[0] <= earliest}
          onClick={() => move(-1)}
        />
        <h2 id={id} aria-live="polite">
          {monthYear(selected)}
        </h2>
        <button type="button" aria-label="Следующий месяц" onClick={() => move(1)} />
      </div>
      <Days days={days} today={today} selection={selection} records={records} />
    </>
  );
}
