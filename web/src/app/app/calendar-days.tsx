"use client";

import Link from "next/link";
import {
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from "react";
import { calendarDate } from "../../features/calendar/selection";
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

type Step = -1 | 1;
type Slide = { date: number; step: Step; change?: boolean };

function useMonthSwipe({ selected, earliest, move }: Selection) {
  const track = useRef<HTMLDivElement>(null);
  const preview = useRef<HTMLDivElement>(null);
  const start = useRef<{ id: number; x: number; y: number; width: number } | null>(null);
  const suppressClick = useRef(false);
  const [slide, setSlide] = useState<Slide | null>(null);
  const date = selected.getTime();
  if (slide && slide.date !== date) setSlide(null);
  const step = slide?.step;
  const month = calendarDate(selected.getFullYear(), selected.getMonth(), 1);
  const next = step && calendarDate(month.getFullYear(), month.getMonth() + step, 1);
  const canGoBack = month > (earliest ?? calendarDate(1, 0, 1));
  const canGoForward = month.getFullYear() < 9999 || month.getMonth() < 11;

  const finish = useEffectEvent((change: boolean, direction: Step) => {
    setSlide(null);
    if (change) move(direction);
  });

  // A fast swipe can end before React has rendered the adjacent month.
  useLayoutEffect(() => {
    const strip = track.current!;
    if (!step) {
      strip.style.transform = "";
      return;
    }
    const change = slide?.change;
    if (change === undefined) return;
    const from = strip.style.transform;
    strip.style.transform = "";
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const height = strip.offsetHeight;
    const animation = strip.animate(
      [
        { transform: from, height: height + "px" },
        {
          transform: `translateX(${change ? -step * 100 : 0}%)`,
          height: (change ? preview.current!.offsetHeight : height) + "px",
        },
      ],
      { duration: reduced ? 0 : change ? 220 : 160, easing: "ease-out", fill: "forwards" },
    );
    animation.onfinish = () => finish(change, step);
    return () => animation.cancel();
  }, [step, slide]);

  function settle(change: boolean) {
    setSlide((current) => current && { ...current, change });
  }

  const handlers = {
    onPointerDown(event: PointerEvent<HTMLDivElement>) {
      if (!event.isPrimary || slide?.change !== undefined) return;
      suppressClick.current = false;
      start.current =
        event.pointerType === "touch" && window.matchMedia("(width < 1024px)").matches
          ? {
              id: event.pointerId,
              x: event.clientX,
              y: event.clientY,
              width: event.currentTarget.clientWidth,
            }
          : null;
    },
    onPointerMove(event: PointerEvent) {
      const from = start.current;
      if (!from || event.pointerId !== from.id) return;
      const dx = event.clientX - from.x;
      if (
        !suppressClick.current &&
        (Math.abs(dx) < 6 || Math.abs(dx) <= Math.abs(event.clientY - from.y))
      )
        return;
      suppressClick.current = true;
      const offset = Math.max(
        canGoForward ? -from.width : 0,
        Math.min(dx, canGoBack ? from.width : 0),
      );
      const direction = offset < 0 ? 1 : offset > 0 ? -1 : null;
      setSlide((current) =>
        current?.step === direction ? current : direction && { date, step: direction },
      );
      track.current!.style.transform = offset ? `translateX(${offset}px)` : "";
    },
    onPointerCancel(event: PointerEvent) {
      if (start.current?.id !== event.pointerId) return;
      suppressClick.current = true;
      start.current = null;
      settle(false);
    },
    onPointerUp(event: PointerEvent) {
      const from = start.current;
      if (!from || event.pointerId !== from.id) return;
      start.current = null;
      const dx = event.clientX - from.x;
      const dy = event.clientY - from.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) >= 44) suppressClick.current = true;
      settle(Math.abs(dx) >= 44 && Math.abs(dx) > Math.abs(dy));
    },
    onClickCapture(event: MouseEvent) {
      if (!suppressClick.current || !event.detail) return;
      suppressClick.current = false;
      event.stopPropagation();
    },
  };
  return { track, preview, next, step, handlers, canGoBack, canGoForward };
}

export function Days({
  days,
  today,
  selection,
  records,
  activeDate,
}: {
  days: Date[];
  today: Date;
  selection?: Selection;
  records?: ReadonlyMap<string, Counts>;
  activeDate?: string;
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
        const record = records?.get(key);
        const label = [selection ? fullDate.format(date) : longDate(date)];
        if (future) label.push("будущая дата");
        if (records && (record || key !== activeDate)) label.push(dayRecords(record));
        if (key === activeDate) label.push("активная тренировка");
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
  activeDate,
}: {
  id: string;
  today: Date;
  selection: Selection;
  records?: ReadonlyMap<string, Counts>;
  activeDate?: string;
}) {
  const { selected, move } = selection;
  const { track, preview, next, step, handlers, canGoBack, canGoForward } =
    useMonthSwipe(selection);
  const days = monthDays(selected);
  return (
    <>
      <div className={styles.navigation}>
        <button
          type="button"
          aria-label="Предыдущий месяц"
          disabled={!canGoBack}
          onClick={() => move(-1)}
        />
        <h2 id={id} aria-live="polite">
          {monthYear(selected)}
        </h2>
        <button
          type="button"
          aria-label="Следующий месяц"
          disabled={!canGoForward}
          onClick={() => move(1)}
        />
      </div>
      <div className={styles.viewport} {...handlers}>
        <div className={styles.track} ref={track}>
          <Days
            days={days}
            today={today}
            selection={selection}
            records={records}
            activeDate={activeDate}
          />
          {next && (
            <div
              className={styles.preview}
              ref={preview}
              inert
              aria-hidden="true"
              style={{ left: step === 1 ? "100%" : "-100%" }}
            >
              <Days days={monthDays(next)} today={today} selection={selection} />
            </div>
          )}
        </div>
      </div>
    </>
  );
}
