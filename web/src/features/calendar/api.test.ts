import { expect, it } from "vitest";
import { isCalendar } from "./api";

const first = { date: "2024-02-01", completedCount: 1, plannedCount: 0 };
const last = { date: "2024-02-29", completedCount: 2, plannedCount: 1 };
const calendar = { month: "2024-02", completedCount: 3, plannedCount: 1, days: [first, last] };

it("accepts the requested month with consistent counts, including an empty month", () => {
  expect(isCalendar(calendar, "2024-02")).toBe(true);
  expect(isCalendar({ ...calendar, completedCount: 0, plannedCount: 0, days: [] }, "2024-02")).toBe(
    true,
  );
  expect(isCalendar(calendar, "2024-03")).toBe(false);
});

it.each([
  { completedCount: 2 },
  { plannedCount: 0 },
  { days: [last, first] },
  { days: [first, { ...last, date: first.date }] },
  { days: [first, { ...last, date: "2024-03-01" }] },
  { days: [first, { ...last, date: "2024-02-30" }] },
  {
    days: [
      { ...first, completedCount: -1 },
      { ...last, completedCount: 4 },
    ],
  },
  { days: [null] },
])("rejects malformed or inconsistent calendar data %j", (change) => {
  expect(isCalendar({ ...calendar, ...change }, "2024-02")).toBe(false);
});
