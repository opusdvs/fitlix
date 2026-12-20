export type CalendarSelection = {
  year: number;
  month: number;
  preferredDay: number;
};

export function selectDate(date: Date): CalendarSelection {
  return { year: date.getFullYear(), month: date.getMonth(), preferredDay: date.getDate() };
}

export function moveMonth({ year, month, preferredDay }: CalendarSelection, offset: -1 | 1) {
  const first = new Date(year, month + offset, 1);
  return { year: first.getFullYear(), month: first.getMonth(), preferredDay };
}

export function selectedDate({ year, month, preferredDay }: CalendarSelection) {
  const lastDay = new Date(year, month + 1, 0).getDate();
  return new Date(year, month, Math.min(preferredDay, lastDay));
}
