import { expect, it } from "vitest";
import { isActiveWorkout, type ActiveWorkout } from "./api";
import { fieldErrors, planErrors, workoutToday } from "./details";

const workout: ActiveWorkout = {
  id: "1",
  status: "active",
  version: 2,
  exercises: [],
  name: "",
  date: "2024-02-29",
  startedAt: "2026-12-01T10:00:00+05:45",
  notes: "",
};

it("keeps the original offset across midnight and on other devices", () => {
  const midnight = Date.parse("2026-12-31T18:15:00Z");
  expect(workoutToday(workout.startedAt, midnight - 1)).toBe("2026-12-31");
  expect(workoutToday(workout.startedAt, midnight)).toBe("2027-01-01");
  expect(workoutToday("2026-01-01T01:00:00-12:00", Date.parse("2026-01-02T03:00:00Z"))).toBe(
    "2026-01-01",
  );
  expect(workoutToday("2026-01-01T01:00:00Z", midnight)).toBe("2026-12-31");
});

it("validates the calendar day separately from the original start", () => {
  expect(isActiveWorkout(workout)).toBe(true);
  expect(isActiveWorkout({ ...workout, date: "2025-02-29" })).toBe(false);
  expect(isActiveWorkout({ ...workout, version: 0 })).toBe(false);
  expect(isActiveWorkout({ ...workout, startedAt: "2026-02-30T00:00:00Z" })).toBe(false);
  expect(fieldErrors({ ...workout, date: "" }).date).toBeDefined();
  expect(fieldErrors(workout, "2024-02-28").date).toBeDefined();
});

it("counts Unicode code points and permits multiline notes", () => {
  const name = "ё".repeat(100);
  const notes = "💪\n".repeat(1000);
  expect(fieldErrors({ ...workout, name, notes })).toEqual({});
  expect(fieldErrors({ ...workout, name: name + "я", notes: notes + "я" })).toMatchObject({
    name: expect.any(String),
    notes: expect.any(String),
  });
});

it("accepts independent repetitions and rejects missing, duplicate or invalid blocks", () => {
  const block = {
    id: "10000000-0000-4000-8000-000000000001",
    sets: [],
    cardio: { durationMinutes: 20, distanceMeters: null, completed: true },
    exercise: { id: "10", name: "Бег", type: "cardio", isPersonal: false },
  };
  const second = { ...block, id: "10000000-0000-4000-8000-000000000002" };
  const valid = (exercises: unknown) => isActiveWorkout({ ...workout, exercises });
  expect(valid([block, second])).toBe(true);
  for (const cardio of [
    null,
    undefined,
    {},
    { ...block.cardio, completed: 1 },
    { ...block.cardio, durationMinutes: null },
    { ...block.cardio, distanceMeters: 0 },
    { ...block.cardio, distanceMeters: 0.1 },
    { ...block.cardio, durationMinutes: 2147483648 },
  ]) {
    expect(valid([{ ...block, cardio }])).toBe(false);
  }
  expect(valid(undefined)).toBe(false);
  expect(valid([block, block])).toBe(false);
  expect(valid([{ ...block, id: "10" }])).toBe(false);
  expect(valid([{ ...block, exercise: { id: "10" } }])).toBe(false);
});

it("validates ordered sets on each strength block before accepting a workout", () => {
  const block = {
    id: "10000000-0000-4000-8000-000000000001",
    exercise: { id: "1", name: "Жим", type: "strength", muscleGroup: "chest", isPersonal: false },
  };
  const set = {
    id: "20000000-0000-4000-8000-000000000001",
    weightGrams: 0,
    reps: null,
    completed: false,
  };
  const valid = (sets: unknown) => isActiveWorkout({ ...workout, exercises: [{ ...block, sets }] });
  expect(valid([set])).toBe(true);
  expect(
    isActiveWorkout({
      ...workout,
      exercises: [
        {
          ...block,
          sets: [],
          cardio: {
            durationMinutes: 10,
            distanceMeters: 100,
            completed: true,
          },
        },
      ],
    }),
  ).toBe(false);
  expect(valid([{ ...set, reps: 1, weightGrams: null, completed: true }])).toBe(true);
  for (const bad of [
    undefined,
    null,
    [null],
    [set, set],
    [{ ...set, id: "2" }],
    [{ ...set, reps: 0 }],
    [{ ...set, reps: 2.5 }],
    [{ ...set, completed: true }],
    [{ ...set, completed: undefined }],
    [{ ...set, reps: 1, completed: "false" }],
    [{ ...set, weightGrams: -1 }],
    [{ id: set.id }],
  ]) {
    expect(valid(bad)).toBe(false);
  }
  expect(
    isActiveWorkout({
      ...workout,
      exercises: [
        {
          ...block,
          exercise: { id: "33", type: "cardio", name: "Бег", isPersonal: false },
          sets: [set],
        },
      ],
    }),
  ).toBe(false);
});

it("allows a new plan for the local day or later and keeps moves in the future", () => {
  const plan = { name: "", date: "2027-01-01", notes: "" };
  expect(planErrors(plan, "2026-12-31")).toEqual({});
  expect(planErrors(plan, "2027-01-01")).toEqual({});
  expect(planErrors(plan, "2027-01-01", "move").date).toBeDefined();
  expect(planErrors(plan, "2027-01-02").date).toBeDefined();
  expect(planErrors({ ...plan, date: "2027-02-29" }, "2027-01-01").date).toBeDefined();
  expect(
    planErrors({ ...plan, name: "я".repeat(101), notes: "💪".repeat(2001) }, "2026-12-31"),
  ).toMatchObject({ name: expect.any(String), notes: expect.any(String) });
});
