import { expect, it } from "vitest";
import { localDateKey, mondayIndex, monthDays, monthYear, weekDays, weekRange } from "./dates";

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
