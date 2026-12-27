import { expect, it } from "vitest";
import { completedMetrics, newExerciseBlock } from "./blocks";

const squat = {
  id: "1",
  name: "Приседания со штангой",
  type: "strength",
  muscleGroup: "legs",
  isBodyweight: false,
  isPersonal: false,
} as const;

it("summarizes all marked sets by weight range and total reps", () => {
  const block = newExerciseBlock(squat);
  block.sets = [
    { id: "1", weightGrams: 60000, reps: 12, completed: true },
    { id: "2", weightGrams: 80000, reps: 10, completed: true },
    { id: "3", weightGrams: 70000, reps: 12, completed: true },
  ];
  expect(completedMetrics(block)).toEqual(["3 подхода", "60–80 кг", "34 повтора"]);
});

it("keeps incomplete or invalid sets open and distinguishes optional and extra weight", () => {
  const block = newExerciseBlock({ ...squat, isBodyweight: true });
  expect(completedMetrics(block)).toBeNull();
  block.sets.push({ id: "1", weightGrams: null, reps: 1, completed: true });
  expect(completedMetrics(block)).toEqual(["1 подход", "1 повтор"]);
  block.sets[0].weightGrams = 2500;
  expect(completedMetrics(block)).toEqual(["1 подход", "+2,5 кг", "1 повтор"]);
  block.sets.push({ id: "2", weightGrams: 0, reps: 10, completed: false });
  expect(completedMetrics(block)).toBeNull();
  block.sets[1].completed = true;
  expect(completedMetrics(block)).toEqual(["2 подхода", "+0–2,5 кг", "11 повторов"]);
  block.sets[1].weightGrams = null;
  expect(completedMetrics(block)).toEqual(["2 подхода", "+0–2,5 кг", "11 повторов"]);
  block.sets[1].weightGrams = "2,";
  expect(completedMetrics(block)).toBeNull();
});

it("summarizes only valid, completed cardio with optional distance", () => {
  const run = { id: "2", name: "Бег", type: "cardio", isPersonal: false } as const;
  const block = newExerciseBlock(run);
  block.cardio = { durationMinutes: 20, distanceMeters: null, completed: false };
  expect(completedMetrics(block)).toBeNull();
  block.cardio.completed = true;
  expect(completedMetrics(block)).toEqual(["20 мин"]);
  block.cardio.distanceMeters = 3200;
  expect(completedMetrics(block)).toEqual(["20 мин", "3,2 км"]);
  block.cardio.distanceMeters = "3,";
  expect(completedMetrics(block)).toBeNull();
});

it("starts strength exercises added to a repeat with three independent empty sets", () => {
  const press = {
    id: "19",
    name: "Жим гантелей лёжа",
    type: "strength",
    muscleGroup: "chest",
    isBodyweight: false,
    isPersonal: false,
  } as const;
  const block = newExerciseBlock(press, { repeat: true });
  expect(block.sets).toHaveLength(3);
  expect(new Set(block.sets.map((set) => set.id)).size).toBe(3);
  for (const set of block.sets) {
    expect(set).toEqual({
      id: expect.any(String),
      weightGrams: null,
      reps: null,
      completed: false,
    });
  }
  expect(newExerciseBlock(press).sets).toEqual([]);
});
