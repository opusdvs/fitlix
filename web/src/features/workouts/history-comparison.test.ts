import { afterEach, expect, it, vi } from "vitest";
import { loadHistoryComparison } from "./history-comparison";
import type { WorkoutSummary } from "./summary";

afterEach(() => vi.unstubAllGlobals());

const bench = {
  position: 1,
  exerciseId: "7",
  name: "Жим штанги лёжа",
  isBodyweight: false,
  sets: [{ number: 2, weightGrams: 70000, reps: 12 }],
  comparison: {
    date: "2025-12-15",
    sets: [
      { previous: { number: 2, weightGrams: 70000, reps: 10 }, weightGramsDelta: 0, repsDelta: 2 },
    ],
  },
};

const summary = {
  id: "9007199254740993",
  date: "2025-12-18",
  status: "completed",
  version: 3,
  name: "Зал",
  notes: "",
  isFirstWorkout: false,
  exercises: [bench],
} satisfies WorkoutSummary;

function load(data: WorkoutSummary, exerciseId = "7") {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(data)));
  return loadHistoryComparison(summary.id, exerciseId, new AbortController().signal);
}

it("summarizes only the first comparable occurrence of the requested exercise", async () => {
  const result = await load({
    ...summary,
    exercises: [
      { ...bench, exerciseId: "8" },
      { ...bench, position: 2, comparison: undefined },
      { ...bench, position: 4 },
      { ...bench, position: 5 },
    ],
  });
  expect(result).toEqual({
    dates: "15 и 18 декабря",
    description: "При том же весе во втором подходе вы сделали на 2 повтора больше.",
    anchor: "exercise-7-4",
  });
  expect(fetch).toHaveBeenCalledWith(
    "/api/v1/workouts/9007199254740993/summary",
    expect.objectContaining({ cache: "no-store" }),
  );
});

it.each([
  ["2025-12-18", "18 декабря"],
  ["2025-11-09", "9 ноября и 18 декабря"],
  ["2024-12-15", "15 декабря 2024 и 18 декабря 2025"],
])("keeps the saved comparison from %s even when only the repeat remains", async (date, dates) => {
  const result = await load({
    ...summary,
    isFirstWorkout: true,
    exercises: [{ ...bench, comparison: { ...bench.comparison, date } }],
  });
  expect(result).toMatchObject({ dates });
});

it.each([
  [3200, "За 20 минут пробежали на 200 м дальше."],
  [3000, "Сопоставимые показатели не изменились."],
] as const)("describes only the run of %i meters", async (distanceMeters, description) => {
  const result = await load(
    {
      ...summary,
      exercises: [
        bench,
        {
          position: 2,
          exerciseId: "33",
          name: "Бег",
          cardio: { durationMinutes: 20, distanceMeters },
          comparison: {
            date: "2025-12-10",
            cardio: {
              previous: { durationMinutes: 20, distanceMeters: 3000 },
              durationMinutesDelta: 0,
              distanceMetersDelta: distanceMeters - 3000,
            },
          },
        },
      ],
    },
    "33",
  );
  expect(result).toEqual({ dates: "10 и 18 декабря", description, anchor: "exercise-33-2" });
});

it("omits a missing comparison and ignores a different workout", async () => {
  expect(await load(summary, "33")).toBeNull();
  expect(await load({ ...summary, exercises: [{ ...bench, comparison: undefined }] })).toBeNull();
  expect(await load({ ...summary, id: "42" })).toBeNull();
});
