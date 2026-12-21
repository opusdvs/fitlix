export type CalendarSelection = {
  year: number;
  month: number;
  preferredDay: number;
};

// The numeric Date constructor maps years 0–99 to 1900–1999.
export function calendarDate(year: number, month: number, day: number) {
  const date = new Date(0);
  date.setFullYear(year, month, day);
  date.setHours(0, 0, 0, 0);
  return date;
}

export function selectDate(date: Date): CalendarSelection {
  return { year: date.getFullYear(), month: date.getMonth(), preferredDay: date.getDate() };
}

export function moveMonth({ year, month, preferredDay }: CalendarSelection, offset: -1 | 1) {
  const first = calendarDate(year, month + offset, 1);
  return { year: first.getFullYear(), month: first.getMonth(), preferredDay };
}

export function selectedDate({ year, month, preferredDay }: CalendarSelection) {
  const lastDay = calendarDate(year, month + 1, 0).getDate();
  return calendarDate(year, month, Math.min(preferredDay, lastDay));
}
