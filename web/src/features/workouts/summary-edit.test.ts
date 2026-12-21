import { afterEach, expect, it, vi } from "vitest";
import { parseValue } from "./metrics";
import type { WorkoutSummary } from "./summary";
import { deleteSummary, editableResults, saveSummary, validResults } from "./summary-edit";

const summary: WorkoutSummary = {
  id: "14",
  status: "completed",
  isFirstWorkout: true,
  version: 4,
  date: "2024-03-01",
  name: "Смешанная",
  notes: "",
  exercises: [
    {
      position: 2,
      exerciseId: "7",
      name: "Жим",
      isBodyweight: false,
      sets: [{ number: 3, weightGrams: 0, reps: 12 }],
    },
    {
      position: 4,
      exerciseId: "33",
      name: "Бег",
      cardio: { durationMinutes: 21, distanceMeters: null },
    },
  ],
};

it("keeps skipped numbers, strips catalog fields and rejects incomplete results", () => {
  const results = editableResults(summary.exercises);
  expect(results).toEqual([
    { position: 2, sets: [{ number: 3, weightGrams: 0, reps: 12 }] },
    { position: 4, cardio: { durationMinutes: 21, distanceMeters: null } },
  ]);
  const [lift, run] = results;
  if (!("sets" in lift && "cardio" in run)) throw new Error("Missing results");
  lift.sets[0].weightGrams = parseValue("weightGrams", "62,75");
  run.cardio.distanceMeters = parseValue("distanceMeters", "3.025");
  expect(validResults(results)).toBe(true);
  expect(lift.sets[0].weightGrams).toBe(62750);
  expect(run.cardio.distanceMeters).toBe(3025);
  expect(summary.exercises[0]).toMatchObject({ sets: [{ weightGrams: 0 }] });
  expect(summary.exercises[1]).toMatchObject({ cardio: { distanceMeters: null } });
  expect(validResults([{ ...run, cardio: { ...run.cardio, durationMinutes: null } }])).toBe(false);
  expect(validResults([{ ...lift, sets: [{ number: 3, weightGrams: null, reps: null }] }])).toBe(
    false,
  );
  expect(validResults([{ ...lift, sets: [{ number: 3, weightGrams: "62,", reps: 12 }] }])).toBe(
    false,
  );
});

const input = {
  version: 3,
  utcOffsetMinutes: 180,
  date: summary.date,
  name: summary.name,
  notes: "",
  exercises: [
    { position: 2, sets: [{ number: 3, weightGrams: 0, reps: 12 }] },
    { position: 4, cardio: { durationMinutes: 21, distanceMeters: null } },
  ],
};

afterEach(() => vi.unstubAllGlobals());

it("deletes only the confirmed version and distinguishes a missing record from a lost reply", async () => {
  const missing = () => Response.json({ code: "workout_not_found" }, { status: 404 });
  const send = () => deleteSummary(summary.id, 4, "token", new AbortController().signal);
  const fetcher = vi.fn().mockResolvedValueOnce(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetcher);
  expect(await send()).toBe("deleted");
  expect(fetcher).toHaveBeenCalledWith(
    "/api/v1/workouts/14/summary?version=4",
    expect.objectContaining({ method: "DELETE", headers: { "X-CSRF-Token": "token" } }),
  );
  fetcher.mockResolvedValueOnce(missing());
  expect(await send()).toBe("missing");
  for (const [response, expected] of [
    [missing(), "deleted"],
    [Response.json(summary), "unavailable"],
    [Response.json({ ...summary, version: 5 }), "conflict"],
    [new Response(null, { status: 404 }), "unavailable"],
  ] as const) {
    fetcher.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(response);
    expect(await send()).toBe(expected);
    expect(fetcher).toHaveBeenLastCalledWith(
      "/api/v1/workouts/14/summary",
      expect.objectContaining({ method: "GET" }),
    );
  }
});

it("confirms a lost response only for the next version and the same submitted values", async () => {
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  for (const [current, expected] of [
    [summary, "saved"],
    [{ ...summary, version: 3 }, "unavailable"],
    [{ ...summary, version: 5 }, "conflict"],
    [{ ...summary, date: "2024-02-29" }, "conflict"],
    [{ ...summary, exercises: [summary.exercises[0]] }, "conflict"],
    [
      {
        ...summary,
        exercises: [
          summary.exercises[0],
          {
            position: 4,
            exerciseId: "33",
            name: "Бег",
            cardio: { durationMinutes: 20, distanceMeters: null },
          },
        ],
      },
      "conflict",
    ],
  ] as const) {
    fetcher
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(Response.json(current));
    expect(await saveSummary(summary.id, input, "token", new AbortController().signal)).toBe(
      expected,
    );
  }
  expect(fetcher).toHaveBeenNthCalledWith(
    1,
    "/api/v1/workouts/14/summary",
    expect.objectContaining({
      method: "PUT",
      headers: expect.objectContaining({ "X-CSRF-Token": "token" }),
      body: JSON.stringify(input),
    }),
  );
});

it("recognizes an already applied retry and preserves conflicting changes", async () => {
  const send = () => saveSummary(summary.id, input, "token", new AbortController().signal);
  const conflict = (value: WorkoutSummary) =>
    Response.json({ code: "summary_conflict", summary: value }, { status: 409 });
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(conflict(summary))
      .mockResolvedValueOnce(conflict({ ...summary, notes: "Другая запись" })),
  );
  expect(await send()).toBe("saved");
  expect(await send()).toBe("conflict");
});
