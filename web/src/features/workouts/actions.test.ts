import { expect, it } from "vitest";
import { nextAction } from "./actions";

it("follows the focused block in a mixed workout, then returns to the first unfinished result", () => {
  const lift = { id: "lift", sets: [{ id: "s", weightGrams: null, reps: 12, completed: false }] };
  const time = { durationMinutes: 20, distanceMeters: null, completed: false };
  const run = { id: "run", sets: [], cardio: time };
  const target = { blockId: "run", setId: null };
  expect(nextAction([lift, run], null)?.blockId).toBe("lift");
  expect(nextAction([lift, run], target)).toEqual({ ...target, blockIndex: 1, field: null });
  expect(nextAction([run, lift], null)?.blockId).toBe("run");
  const done = { ...run, cardio: { ...time, completed: true } };
  expect(nextAction([done, lift], target)?.blockId).toBe("lift");
  expect(nextAction([done], null)).toBeNull();
  const invalid = { ...run, cardio: { ...time, distanceMeters: "0" } };
  expect(nextAction([invalid], null)?.field).toBe("distanceMeters");
  const empty = { ...run, cardio: { ...time, durationMinutes: null } };
  expect(nextAction([empty], null)?.field).toBe("durationMinutes");
});

it("starts at the first unmarked set and uses its number within the exercise", () => {
  const done = { id: "1", weightGrams: null, reps: 12, completed: true };
  const empty = { id: "3", weightGrams: null, reps: null, completed: false };
  const blocks = [
    { id: "a", sets: [done] },
    { id: "b", sets: [] },
    { id: "c", sets: [done, { ...done, id: "2" }, empty] },
  ];
  expect(nextAction(blocks, null)).toEqual({
    blockId: "c",
    blockIndex: 2,
    setId: "3",
    number: 3,
    field: "weightGrams",
  });
  expect(nextAction(blocks.slice(0, 2), null)).toBeNull();
  expect(nextAction([], null)).toBeNull();
});

it("follows the last edit across reordering until the set is marked or removed", () => {
  const empty = { id: "1", weightGrams: null, reps: null, completed: false };
  const first = { id: "a", sets: [empty] };
  const second = { id: "b", sets: [{ ...empty, id: "2" }, empty] };
  const target = { blockId: "b", setId: "1" };
  expect(nextAction([first, second], target)).toMatchObject({ ...target, number: 2 });
  expect(nextAction([second, first], target)).toMatchObject({ ...target, number: 2 });
  const done = { ...second, sets: [{ ...empty, reps: 12, completed: true }] };
  expect(nextAction([done, first], target)?.blockId).toBe("a");
  expect(nextAction([first], target)?.blockId).toBe("a");
});

it.each([
  [null, null, "weightGrams"],
  [0, null, "reps"],
  [62500, "0", "reps"],
  [null, "1,5", "reps"],
  ["62,", 8, "weightGrams"],
  ["-1", "0", "weightGrams"],
  [null, 8, null],
  [62500, 8, null],
] as const)(
  "chooses a field or completion for weight %s and reps %s",
  (weightGrams, reps, field) => {
    const set = { id: "1", weightGrams, reps, completed: false };
    expect(nextAction([{ id: "a", sets: [set] }], null)?.field).toBe(field);
  },
);
