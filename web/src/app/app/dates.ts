export const weekdays = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];

const dayMonth = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long" });
const month = new Intl.DateTimeFormat("ru-RU", { month: "long" });
const shortMonth = new Intl.DateTimeFormat("ru-RU", { month: "short" });
const weekday = new Intl.DateTimeFormat("ru-RU", { weekday: "long" });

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
  return `${date.getFullYear()}-${mm}-${dd}`;
}

function daysFrom(date: Date, first: number, count: number) {
  return Array.from(
    { length: count },
    (_, index) => new Date(date.getFullYear(), date.getMonth(), first + index),
  );
}

export function weekDays(date: Date) {
  return daysFrom(date, date.getDate() - mondayIndex(date), 7);
}

export function monthDays(date: Date) {
  const last = new Date(date.getFullYear(), date.getMonth() + 1, 0);
  return daysFrom(date, 1, last.getDate());
}

export function weekRange(days: Date[]) {
  const first = days[0];
  const last = days[6];
  const label = (day: Date) => `${day.getDate()} ${shortMonth.format(day).replace(/\.$/, "")}`;
  const start = first.getMonth() === last.getMonth() ? first.getDate() : label(first);
  return `${start}–${label(last)}`;
}
