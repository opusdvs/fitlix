import { expect, it } from "vitest";
import type { SummaryExercise } from "./summary";
import { describeChanges } from "./summary-changes";

const date = "2025-12-15";
const bench = {
  position: 1,
  exerciseId: "7",
  name: "Жим штанги лёжа",
  isBodyweight: false,
  sets: [
    { number: 1, weightGrams: 60000, reps: 12 },
    { number: 2, weightGrams: 70000, reps: 12 },
    { number: 3, weightGrams: 80000, reps: 10 },
  ],
  comparison: {
    date,
    sets: [
      { previous: { number: 1, weightGrams: 60000, reps: 12 }, weightGramsDelta: 0, repsDelta: 0 },
      { previous: { number: 2, weightGrams: 70000, reps: 10 }, weightGramsDelta: 0, repsDelta: 2 },
      { previous: { number: 3, weightGrams: 80000, reps: 8 }, weightGramsDelta: 0, repsDelta: 2 },
    ],
  },
} satisfies SummaryExercise;

const run = {
  position: 2,
  exerciseId: "33",
  name: "Бег",
  cardio: { durationMinutes: 20, distanceMeters: 3200 },
  comparison: {
    date,
    cardio: {
      previous: { durationMinutes: 20, distanceMeters: 3000 },
      durationMinutesDelta: 0,
      distanceMetersDelta: 200,
    },
  },
} satisfies SummaryExercise;

it("groups matching changes in adjacent sets and describes the distance over the same time", () => {
  expect(describeChanges([bench, run])).toBe(
    "При том же весе во втором и третьем подходах вы сделали на 2 повтора больше. " +
      "За 20 минут пробежали на 200 м дальше.",
  );
});

it("describes both changes for bodyweight sets and preserves gaps in the numbering", () => {
  const pullUps = {
    position: 1,
    exerciseId: "11",
    name: "Подтягивания",
    isBodyweight: true,
    sets: [
      { number: 1, weightGrams: 2750, reps: 6 },
      { number: 3, weightGrams: 2750, reps: 6 },
    ],
    comparison: {
      date,
      sets: [1, 3].map((number) => ({
        previous: { number, weightGrams: 0, reps: 7 },
        weightGramsDelta: 2750,
        repsDelta: -1,
      })),
    },
  };
  expect(describeChanges([pullUps])).toBe(
    "В первом подходе дополнительный вес вырос на 2,75 кг, а вы сделали на 1 повтор меньше. " +
      "В третьем подходе дополнительный вес вырос на 2,75 кг, а вы сделали на 1 повтор меньше.",
  );
});

it("only mentions equal extra weight when both weights are recorded, including zero", () => {
  const item = {
    position: 1,
    exerciseId: "11",
    name: "Подтягивания",
    isBodyweight: true,
    sets: [
      { number: 1, weightGrams: null, reps: 15 },
      { number: 2, weightGrams: 0, reps: 15 },
    ],
    comparison: {
      date,
      sets: [
        { previous: { number: 1, weightGrams: 0, reps: 10 }, weightGramsDelta: null, repsDelta: 5 },
        { previous: { number: 2, weightGrams: 0, reps: 10 }, weightGramsDelta: 0, repsDelta: 5 },
      ],
    },
  };
  expect(describeChanges([item])).toBe(
    "В первом подходе вы сделали на 5 повторов больше. " +
      "При том же дополнительном весе во втором подходе вы сделали на 5 повторов больше.",
  );
});

it.each([
  [19, 4250, "Время сократилось на 1 минуту, а дистанция выросла на 1,25 км."],
  [22, null, "Время увеличилось на 2 минуты."],
  [20, 2800, "За 20 минут вы преодолели на 200 м меньше."],
  [25, 3000, "Время увеличилось на 5 минут."],
] as const)(
  "describes cycling for %s min and %s m without assuming a running pace",
  (minutes, meters, text) => {
    const ride = {
      ...run,
      name: "Езда на велосипеде",
      cardio: { durationMinutes: minutes, distanceMeters: meters },
      comparison: {
        date,
        cardio: {
          previous: run.comparison.cardio.previous,
          durationMinutesDelta: minutes - 20,
          distanceMetersDelta: meters === null ? null : meters - 3000,
        },
      },
    };
    expect(describeChanges([ride])).toBe(text);
  },
);

it("distinguishes no comparisons from unchanged comparable results", () => {
  const first = { ...bench, comparison: undefined };
  expect(describeChanges([first])).toBeNull();
  const unchanged = {
    ...run,
    cardio: { durationMinutes: 20, distanceMeters: null },
    comparison: {
      date,
      cardio: {
        previous: run.comparison.cardio.previous,
        durationMinutesDelta: 0,
        distanceMetersDelta: null,
      },
    },
  };
  expect(describeChanges([first, unchanged])).toBe("Сопоставимые показатели не изменились.");
});

it("keeps the first two changes in order, preferring a mix of strength and cardio", () => {
  const second = {
    ...bench,
    position: 2,
    sets: [{ number: 1, weightGrams: 57500, reps: 12 }],
    comparison: {
      date,
      sets: [{ ...bench.comparison.sets[0], weightGramsDelta: -2500 }],
    },
  };
  const third = { ...bench, name: "Жим гантелей", position: 3 };
  const one =
    "«Жим штанги лёжа (позиция 1)» — при том же весе во втором и третьем подходах вы сделали на 2 повтора больше.";
  const two = "«Жим штанги лёжа (позиция 2)» — в первом подходе вес снизился на 2,5 кг.";
  expect(describeChanges([bench, second, third])).toBe(one + " " + two);
  expect(describeChanges([bench, second, third, { ...run, position: 4 }])).toBe(
    one + " За 20 минут пробежали на 200 м дальше.",
  );
  expect(describeChanges([{ ...run, position: 1 }, second])).toBe(
    "За 20 минут пробежали на 200 м дальше. В первом подходе вес снизился на 2,5 кг.",
  );
});
