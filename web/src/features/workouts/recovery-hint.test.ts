import { expect, it } from "vitest";
import { nextAction } from "./actions";
import type { WorkoutExercise } from "./api";
import { recoveryHint } from "./recovery-hint";

function bench(...marks: boolean[]): WorkoutExercise {
  return {
    id: "bench",
    exercise: {
      id: "1",
      type: "strength",
      muscleGroup: "chest",
      name: "Жим штанги лёжа",
      isPersonal: false,
    },
    sets: marks.map((completed, i) => ({
      id: String(i),
      weightGrams: null,
      reps: 10,
      completed,
    })),
  };
}

function hint(...blocks: WorkoutExercise[]) {
  return recoveryHint(blocks, nextAction(blocks, null));
}

it("guides the athlete to the first unchecked set even when a later one is marked", () => {
  expect(hint(bench(true, true, false))).toBe("Два подхода уже записаны. Продолжайте с третьего.");
  expect(hint(bench(true, false, true))).toBe("Два подхода уже записаны. Продолжайте со второго.");
  expect(hint(bench(false))).toBe("Начните с первого подхода.");
});

it.each([
  [1, "Один подход уже записан. Продолжайте со второго."],
  [3, "Три подхода уже записаны. Продолжайте с четвёртого."],
  [5, "Выполнено 5 подходов. Продолжайте с подхода 6."],
  [11, "Выполнено 11 подходов. Продолжайте с подхода 12."],
  [21, "21 подход уже записан. Продолжайте с подхода 22."],
  [22, "22 подхода уже записаны. Продолжайте с подхода 23."],
] as const)("uses the correct set count after %i completed sets", (count, expected) => {
  expect(hint(bench(...Array<boolean>(count).fill(true), false))).toBe(expected);
});

it("numbers sets within the target exercise and distinguishes repeated blocks", () => {
  const first = bench(true, true, true, true);
  const second = { ...bench(true, false), id: "second" };
  const squat = { ...first, exercise: { ...first.exercise, id: "2", name: "Приседания" } };
  expect(hint(squat, second)).toBe(
    "Выполнено 5 подходов. Продолжайте с подхода 2 в упражнении «Жим штанги лёжа».",
  );
  expect(hint(first, second)).toBe(
    "Выполнено 5 подходов. Продолжайте с подхода 2 в упражнении «Жим штанги лёжа» (позиция 2).",
  );
});

it("follows the same pending result as the main action in a mixed workout", () => {
  const run: WorkoutExercise = {
    id: "run",
    exercise: { id: "3", type: "cardio", name: "Бег", isPersonal: false },
    sets: [],
    cardio: { durationMinutes: 20, distanceMeters: "3,", completed: false },
  };
  const blocks = [run, bench(false)];
  expect(hint(...blocks)).toBe("Продолжайте с упражнения «Бег».");
  const action = nextAction(blocks, { blockId: "bench", setId: "0" });
  expect(recoveryHint(blocks, action)).toBe(
    "Продолжайте с подхода 1 в упражнении «Жим штанги лёжа».",
  );
});

it("does not suggest a nonexistent next set for empty or fully marked workouts", () => {
  const done: WorkoutExercise = {
    id: "run",
    exercise: { id: "3", type: "cardio", name: "Бег", isPersonal: false },
    sets: [],
    cardio: { durationMinutes: 20, distanceMeters: null, completed: true },
  };
  expect(hint()).toBe("Черновик восстановлен. Можно продолжить запись.");
  expect(hint(bench())).toBe("Черновик восстановлен. Можно продолжить запись.");
  expect(hint(bench(true))).toBe("Все подходы отмечены.");
  expect(hint(done)).toBe("Все кардиоупражнения отмечены.");
  expect(hint(bench(true), done)).toBe("Все подходы и кардиоупражнения отмечены.");
});
