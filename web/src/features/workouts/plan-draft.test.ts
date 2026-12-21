import { expect, test } from "vitest";
import type { Exercise } from "../exercises/api";
import { parseValue } from "./metrics";
import { blockActions, newExerciseBlock } from "./blocks";
import { planGoals } from "./plan-draft";

const pullUp: Exercise = {
  id: "4",
  name: "Подтягивания",
  isPersonal: false,
  type: "strength",
  isBodyweight: true,
  muscleGroup: "back",
};
const run: Exercise = { id: "6", name: "Бег", isPersonal: false, type: "cardio" };

test("repeated exercises start without sets and keep independent goals in the chosen order", () => {
  const first = newExerciseBlock(pullUp);
  const second = newExerciseBlock(pullUp);
  expect(first.id).not.toEqual(second.id);
  expect(first.sets).toEqual([]);
  const id = crypto.randomUUID();
  let items = [first, second];
  const actions = blockActions((update) => {
    items = update(items);
  });
  actions.editSets(first.id, (sets) => [
    ...sets,
    {
      id,
      weightGrams: parseValue("weightGrams", "2,05"),
      reps: null,
      completed: false,
    },
  ]);
  actions.move(second.id, 0);
  expect(planGoals(items)).toStrictEqual([
    { id: second.id, exerciseId: "4", sets: [] },
    { id: first.id, exerciseId: "4", sets: [{ id, weightGrams: 2050, reps: null }] },
  ]);
  actions.remove(first.id);
  expect(planGoals(items)).toEqual([{ id: second.id, exerciseId: "4", sets: [] }]);
  expect(planGoals([])).toEqual([]);
});

test("distance alone is a valid goal, unfinished input must be corrected before saving", () => {
  const block = newExerciseBlock(run);
  const cardio = block.cardio!;
  expect(planGoals([block])).toEqual([
    { id: block.id, exerciseId: "6", cardio: { durationMinutes: null, distanceMeters: null } },
  ]);
  cardio.distanceMeters = parseValue("distanceMeters", "3,");
  expect(planGoals([block])).toBeNull();
  cardio.distanceMeters = parseValue("distanceMeters", "3.025");
  expect(planGoals([block])).toStrictEqual([
    { id: block.id, exerciseId: "6", cardio: { durationMinutes: null, distanceMeters: 3025 } },
  ]);
  expect(newExerciseBlock(run).cardio?.distanceMeters).toBeNull();
});
