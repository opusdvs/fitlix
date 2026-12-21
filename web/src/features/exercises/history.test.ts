import { afterEach, expect, it, vi } from "vitest";
import { loadWorkoutCount, workoutCountLabel } from "./history";

afterEach(() => vi.unstubAllGlobals());

it.each([
  [0, "0 тренировок"],
  [1, "1 тренировка"],
  [2, "2 тренировки"],
  [5, "5 тренировок"],
  [11, "11 тренировок"],
  [21, "21 тренировка"],
  [24, "24 тренировки"],
] as const)("formats %i workouts", (count, label) => {
  expect(workoutCountLabel(count)).toBe(label);
});

it("requests only the count for the open exercise and distinguishes zero from failure", async () => {
  const exercise = { id: "42", name: "Интервалы", isPersonal: true, type: "cardio" };
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  const signal = new AbortController().signal;
  for (const [response, expected] of [
    [Response.json({ exercise, workoutCount: 0 }), 0],
    [Response.json({ exercise, workoutCount: -1 }), "unavailable"],
    [Response.json({ exercise: { ...exercise, id: "43" }, workoutCount: 2 }), "unavailable"],
    [new Response(null, { status: 503 }), "unavailable"],
    [new Response(null, { status: 401 }), "unauthorized"],
  ] as const) {
    fetcher.mockResolvedValueOnce(response);
    expect(await loadWorkoutCount("42", signal)).toBe(expected);
  }
  expect(fetcher).toHaveBeenCalledWith(
    "/api/v1/exercises/42/history?countOnly=true",
    expect.objectContaining({ cache: "no-store" }),
  );
});
