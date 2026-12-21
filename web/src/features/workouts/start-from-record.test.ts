import { afterEach, expect, it, vi } from "vitest";
import { startFromRecord } from "./start-from-record";
import { isActiveWorkout } from "./api";

const sourceWorkout = { id: "9007199254740993", version: 3, date: "2025-12-31" };
const source = { ...sourceWorkout, name: "Утро", status: "completed" as const };
const recording = {
  sourceWorkout,
  id: "9007199254740994",
  status: "active",
  version: 1,
  startedAt: "2026-01-01T00:15:00+03:00",
  date: "2026-01-01",
  name: "Утро",
  notes: "",
  exercises: [],
};
const signal = new AbortController().signal;
afterEach(() => vi.unstubAllGlobals());

it.each([200, 201])("opens a repeat for the selected version on %i", async (status) => {
  const request = vi.fn().mockResolvedValue(Response.json(recording, { status }));
  vi.stubGlobal("fetch", request);
  expect(await startFromRecord(source, "token", signal)).toEqual(recording);
  expect(request).toHaveBeenCalledExactlyOnceWith(
    "/api/v1/workouts/9007199254740993/repeat",
    expect.objectContaining({
      method: "POST",
      body: JSON.stringify({ version: 3, utcOffsetMinutes: -new Date().getTimezoneOffset() }),
      headers: expect.objectContaining({ "X-CSRF-Token": "token" }),
    }),
  );
});

it.each(["workout_active", "workout_changed", "workout_exercise_changed"])(
  "recognizes %s on a repeat",
  async (code) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ code }, { status: 409 })));
    expect(await startFromRecord(source, "token", signal)).toBe(code);
  },
);

it("rejects malformed or unrelated sources", async () => {
  for (const change of [{ date: "2025-02-29" }, { version: 0 }, { id: "01" }]) {
    expect(isActiveWorkout({ ...recording, sourceWorkout: { ...sourceWorkout, ...change } })).toBe(
      false,
    );
  }
  expect(isActiveWorkout({ ...recording, planGoals: [] })).toBe(false);
  for (const change of [{ version: 2 }, { id: "42" }]) {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          Response.json({ ...recording, sourceWorkout: { ...sourceWorkout, ...change } }),
        ),
    );
    expect(await startFromRecord(source, "token", signal)).toBe("unavailable");
  }
});

it("rejects malformed, ambiguous or duplicate previous results", () => {
  const hint = {
    blockId: "10000000-0000-4000-8000-000000000001",
    date: sourceWorkout.date,
    cardio: { durationMinutes: 21, distanceMeters: null },
  };
  const set = { id: "20000000-0000-4000-8000-000000000001", weightGrams: 0, reps: 12 };
  for (const previousResults of [
    null,
    [null],
    [hint, hint],
    [{ ...hint, date: "2025-02-29" }],
    [{ ...hint, sets: [set] }],
    [{ ...hint, cardio: { ...hint.cardio, durationMinutes: null } }],
    [{ blockId: hint.blockId, date: hint.date, sets: [{ ...set, reps: null }] }],
  ]) {
    expect(isActiveWorkout({ ...recording, previousResults })).toBe(false);
  }
});
