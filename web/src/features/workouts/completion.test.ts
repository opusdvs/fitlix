import { expect, it } from "vitest";
import type { WorkoutExercise } from "./api";
import { completionSummary } from "./completion";

const set = { id: "s", weightGrams: null, reps: 12, completed: true };
const lift: WorkoutExercise = {
  id: "a",
  exercise: {
    id: "1",
    name: "Жим штанги лёжа",
    type: "strength",
    muscleGroup: "chest",
    isPersonal: false,
  },
  sets: [set],
};
const run: WorkoutExercise = {
  id: "b",
  exercise: { id: "33", name: "Бег", type: "cardio", isPersonal: false },
  sets: [],
  cardio: { durationMinutes: 20, distanceMeters: 3200, completed: true },
};

it("lists only marked results in order, keeping repeated blocks separate", () => {
  expect(
    completionSummary([
      lift,
      run,
      { ...lift, id: "c", sets: [set, { ...set, id: "2" }, { ...set, id: "3", completed: false }] },
      { ...run, id: "d", cardio: { ...run.cardio!, distanceMeters: null } },
    ]),
  ).toEqual([
    { id: "a", name: "Жим штанги лёжа (позиция 1)", result: "1 подход" },
    { id: "b", name: "Бег (позиция 2)", result: "20 мин, 3,2 км" },
    { id: "c", name: "Жим штанги лёжа (позиция 3)", result: "2 подхода" },
    { id: "d", name: "Бег (позиция 4)", result: "20 мин" },
  ]);
});

it("does not count unmarked or empty exercises", () => {
  expect(
    completionSummary([
      { ...lift, sets: [{ ...set, completed: false }] },
      { ...lift, id: "c", sets: [] },
      { ...run, cardio: { ...run.cardio!, completed: false } },
    ]),
  ).toEqual([]);
});

it.each([
  [5, "5 подходов"],
  [11, "11 подходов"],
  [21, "21 подход"],
] as const)("formats %i sets", (count, label) => {
  const sets = Array.from({ length: count }, (_, index) => ({ ...set, id: String(index) }));
  expect(completionSummary([{ ...lift, sets }])[0].result).toBe(label);
});
