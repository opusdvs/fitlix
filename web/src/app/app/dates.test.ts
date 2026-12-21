import { expect, it } from "vitest";
import {
  emptyDay,
  localDateKey,
  mondayIndex,
  monthDays,
  monthYear,
  weekDays,
  weekRange,
} from "./dates";

it("starts on Monday and keeps the full week across New Year", () => {
  const days = weekDays(new Date(2027, 0, 3, 23, 59));
  expect(days.map(localDateKey)).toEqual([
    "2026-12-28",
    "2026-12-29",
    "2026-12-30",
    "2026-12-31",
    "2027-01-01",
    "2027-01-02",
    "2027-01-03",
  ]);
  expect(weekRange(days)).toBe("28 дек–3 янв");
  expect(weekRange(weekDays(new Date(2027, 0, 4)))).toBe("4–10 янв");
});

it.each([
  [2024, 1, 29, 3],
  [2025, 1, 28, 5],
  [2026, 10, 30, 6],
  [2026, 11, 31, 1],
])("lays out %i, month index %i, from its actual first weekday", (year, month, count, offset) => {
  const days = monthDays(new Date(year, month, 20));
  expect(days).toHaveLength(count);
  expect(days[0]).toEqual(new Date(year, month, 1));
  expect(mondayIndex(days[0])).toBe(offset);
  expect(days.at(-1)).toEqual(new Date(year, month, count));
});

it("formats the calendar from local dates", () => {
  const today = new Date(2026, 11, 18, 0, 1);
  expect(localDateKey(today)).toBe("2026-12-18");
  expect(monthYear(today)).toBe("Декабрь 2026");
  expect(weekRange(weekDays(today))).toBe("14–20 дек");
});

it("describes the month separately from the action for the selected date", () => {
  const today = new Date(2027, 0, 1);
  const past = new Date(2026, 11, 16);
  const empty = { completedCount: 0, plannedCount: 0 };
  const start = { kind: "start", label: "Начать тренировку" };
  const add = { kind: "start", label: "Добавить за 16 декабря", date: "2026-12-16" };
  expect(emptyDay(today, today, empty)).toEqual({
    description: "В январе пока нет тренировок.",
    action: start,
  });
  expect(emptyDay(past, today, empty)).toEqual({
    description: "В декабре пока нет тренировок.",
    action: add,
  });
  const description = "За этот день нет записей.";
  expect(emptyDay(today, today, { ...empty, plannedCount: 1 })).toEqual({
    description,
    action: start,
  });
  expect(emptyDay(past, today, { ...empty, completedCount: 1 })).toEqual({
    description,
    action: add,
  });
});

it.each([
  { completedCount: 0, plannedCount: 0 },
  { completedCount: 2, plannedCount: 1 },
])("offers planning for an empty future day across New Year with %o", (counts) => {
  expect(emptyDay(new Date(2027, 0, 1), new Date(2026, 11, 31), counts)).toEqual({
    description: "Составьте план заранее. Начать занятие можно будет 1 января.",
    action: { kind: "plan", label: "Запланировать тренировку", date: "2027-01-01" },
  });
});

it("keeps all four digits of a moved workout's year in calendar keys", () => {
  const date = new Date("0004-02-29T00:00:00");
  expect(localDateKey(date)).toBe("0004-02-29");
  expect(monthDays(date).map(localDateKey).at(-1)).toBe("0004-02-29");
});
