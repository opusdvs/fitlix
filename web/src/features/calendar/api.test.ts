import { expect, it } from "vitest";
import { isCalendar } from "./api";

const result = { exerciseCount: 2, setCount: 3, durationMinutes: 20, distanceMeters: null };
const mixed = { id: "9", name: "Грудь и кардио", status: "completed", version: 3, result };
const run = {
  ...mixed,
  id: "10",
  name: "Бег",
  result: { exerciseCount: 1, setCount: 0, durationMinutes: 25, distanceMeters: 4000 },
};
const plan = {
  id: "11",
  name: "",
  status: "planned",
  version: 1,
  notes: "",
  exercises: ["Бег", "Бег"],
  goals: [
    { setCount: 0, durationMinutes: 20 },
    { setCount: 0, durationMinutes: null },
  ],
};
const first = {
  date: "2024-02-01",
  completedCount: 1,
  plannedCount: 0,
  workouts: [{ ...mixed, id: "9007199254740993" }],
};
const last = {
  date: "2024-02-29",
  completedCount: 2,
  plannedCount: 1,
  workouts: [plan, mixed, run],
};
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

it.each([
  { workouts: undefined },
  { workouts: [plan, mixed] },
  { workouts: [plan, mixed, mixed] },
  { workouts: [plan, mixed, first.workouts[0]] },
  { workouts: [mixed, run, plan] },
  { workouts: [plan, run, mixed] },
  { workouts: [plan, mixed, { ...run, status: "active" }] },
  { workouts: [plan, mixed, { ...run, id: "../1" }] },
  { workouts: [plan, mixed, { ...run, result: { ...result, distanceMeters: 0 } }] },
  { workouts: [plan, mixed, { ...run, version: 0 }] },
  { workouts: [plan, mixed, { ...run, result: null }] },
  { workouts: [{ ...plan, exercises: [""] }, mixed, run] },
  { workouts: [{ ...plan, version: 0 }, mixed, run] },
  { workouts: [{ ...plan, goals: [] }, mixed, run] },
  { workouts: [{ ...plan, goals: [null, null] }, mixed, run] },
  { workouts: [{ ...plan, notes: null }, mixed, run] },
  { workouts: [null, mixed, run] },
])("rejects invalid workouts %j", (change) => {
  expect(isCalendar({ ...calendar, days: [first, { ...last, ...change }] }, "2024-02")).toBe(false);
});
