import { expect, it } from "vitest";
import { moveMonth, selectDate, selectedDate } from "./selection";

it.each([
  [2026, 28],
  [2024, 29],
])("keeps the preferred day through February %i in both directions", (year, lastDay) => {
  const january = selectDate(new Date(year, 0, 31));
  const february = moveMonth(january, 1);
  expect(selectedDate(february)).toEqual(new Date(year, 1, lastDay));

  const march = moveMonth(february, 1);
  expect(selectedDate(march)).toEqual(new Date(year, 2, 31));
  expect(selectedDate(moveMonth(moveMonth(march, -1), -1))).toEqual(new Date(year, 0, 31));
});

it("crosses the year boundary without skipping a month", () => {
  const december = selectDate(new Date(2026, 11, 31));
  const january = moveMonth(december, 1);
  expect(selectedDate(january)).toEqual(new Date(2027, 0, 31));
  expect(selectedDate(moveMonth(january, -1))).toEqual(new Date(2026, 11, 31));
});

it("uses the explicitly selected day even if it is the last day of a short month", () => {
  const february = moveMonth(selectDate(new Date(2026, 0, 31)), 1);
  const explicit = selectDate(selectedDate(february));
  expect(selectedDate(moveMonth(explicit, 1))).toEqual(new Date(2026, 2, 28));
});
