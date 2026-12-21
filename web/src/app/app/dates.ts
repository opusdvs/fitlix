import type { WorkoutCalendar } from "../../features/calendar/api";
import { calendarDate } from "../../features/calendar/selection";

export const weekdays = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];

export const dayMonth = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long" });
const month = new Intl.DateTimeFormat("ru-RU", { month: "long" });
const shortMonth = new Intl.DateTimeFormat("ru-RU", { month: "short" });
const weekday = new Intl.DateTimeFormat("ru-RU", { weekday: "long" });
const monthPrepositional = [
  "январе",
  "феврале",
  "марте",
  "апреле",
  "мае",
  "июне",
  "июле",
  "августе",
  "сентябре",
  "октябре",
  "ноябре",
  "декабре",
];

export function mondayIndex(date: Date) {
  return (date.getDay() + 6) % 7;
}

export function shortDate(date: Date) {
  return `${weekdays[mondayIndex(date)]}, ${dayMonth.format(date)}`;
}

export function longDate(date: Date) {
  return `${dayMonth.format(date)}, ${weekday.format(date)}`;
}

export function monthYear(date: Date) {
  const name = month.format(date);
  return `${name[0].toUpperCase()}${name.slice(1)} ${date.getFullYear()}`;
}

export function localDateKey(date: Date) {
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  return `${String(date.getFullYear()).padStart(4, "0")}-${mm}-${dd}`;
}

export function emptyDay(
  selected: Date,
  today: Date,
  { completedCount, plannedCount }: Pick<WorkoutCalendar, "completedCount" | "plannedCount">,
): {
  description: string;
  action:
    { kind: "start"; label: string; date?: string } | { kind: "plan"; label: string; date: string };
} {
  if (selected > today) {
    return {
      description: `Составьте план заранее. Начать занятие можно будет ${dayMonth.format(selected)}.`,
      action: { kind: "plan", label: "Запланировать тренировку", date: localDateKey(selected) },
    };
  }
  const description =
    completedCount || plannedCount
      ? "За этот день нет записей."
      : `В ${monthPrepositional[selected.getMonth()]} пока нет тренировок.`;
  return {
    description,
    action:
      selected < today
        ? {
            kind: "start",
            label: `Добавить за ${dayMonth.format(selected)}`,
            date: localDateKey(selected),
          }
        : { kind: "start", label: "Начать тренировку" },
  };
}

function daysFrom(date: Date, first: number, count: number) {
  return Array.from({ length: count }, (_, index) =>
    calendarDate(date.getFullYear(), date.getMonth(), first + index),
  );
}

export function weekDays(date: Date) {
  return daysFrom(date, date.getDate() - mondayIndex(date), 7);
}

export function monthDays(date: Date) {
  const last = calendarDate(date.getFullYear(), date.getMonth() + 1, 0);
  return daysFrom(date, 1, last.getDate());
}

export function weekRange(days: Date[]) {
  const first = days[0];
  const last = days[6];
  const start = first.getMonth() === last.getMonth() ? first.getDate() : shortDayMonth(first);
  return `${start}–${shortDayMonth(last)}`;
}

export function shortDayMonth(day: Date) {
  return `${day.getDate()} ${shortMonth.format(day).replace(/\.$/, "")}`;
}
