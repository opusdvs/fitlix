import { expect, it } from "vitest";
import { newExerciseBlock } from "./blocks";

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
