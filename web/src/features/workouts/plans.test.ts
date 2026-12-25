import { afterEach, expect, it, vi } from "vitest";
import type { components } from "../../shared/api/schema";
import { changePlan, createPlan, readPlan, readPlanForMove } from "./plans";
import { startFromRecord } from "./start-from-record";
import { planDraft, planGoals } from "./plan-draft";
import { exerciseMotion } from "../exercises/motion";

const details = { date: "2096-04-05", name: "Утро", notes: "Спокойный темп" };
const lift = {
  id: "00000000-0000-4000-8000-000000000001",
  exerciseId: "11",
  sets: [
    { id: "00000000-0000-4000-8000-000000000002", weightGrams: 0, reps: 12 },
    { id: "00000000-0000-4000-8000-000000000003", weightGrams: 1250, reps: null },
  ],
};
const run = {
  id: "00000000-0000-4000-8000-000000000004",
  exerciseId: "33",
  cardio: { durationMinutes: null, distanceMeters: 3025 },
};
const repeat = { ...lift, id: "00000000-0000-4000-8000-000000000005", sets: [] };
const input = {
  ...details,
  requestId: "00000000-0000-4000-8000-000000000006",
  utcOffsetMinutes: 180,
  exercises: [lift, run, repeat],
} satisfies components["schemas"]["CreateWorkoutPlan"];
const savedLift = { ...lift, name: "Подтягивания", isPersonal: false, isBodyweight: true };
const savedRun = { ...run, name: "Бег", isPersonal: false, isBodyweight: false };
const savedRepeat = { ...savedLift, ...repeat };
const plan = {
  ...details,
  id: "9007199254740993",
  status: "planned",
  version: 1,
  exercises: [savedLift, savedRun, savedRepeat],
} satisfies components["schemas"]["WorkoutPlan"];
const signal = new AbortController().signal;

afterEach(() => vi.unstubAllGlobals());

it("keeps a personal exercise static when a catalog exercise shares its name", () => {
  const personal = { ...savedRepeat, exerciseId: "51", isPersonal: true };
  const [shared, own] = planDraft({ ...plan, exercises: [savedLift, personal] });
  expect(exerciseMotion(shared.exercise)).toBeDefined();
  expect(exerciseMotion(own.exercise)).toBeUndefined();
});

it.each([201, 200])(
  "confirms a mixed plan with repeated exercises and optional goals on %i",
  async (status) => {
    const request = vi.fn().mockResolvedValue(Response.json(plan, { status }));
    vi.stubGlobal("fetch", request);
    expect(await createPlan(input, "token", signal)).toBe("saved");
    expect(request).toHaveBeenCalledExactlyOnceWith(
      "/api/v1/workouts/plans",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify(input),
        headers: expect.objectContaining({ "X-CSRF-Token": "token" }),
      }),
    );
  },
);

const [first, second] = lift.sets;
it.each([
  ["date", { date: "2096-04-06" }],
  ["name", { name: "" }],
  ["notes", { notes: "" }],
  ["version", { version: 2 }],
  ["exercise count", { exercises: [savedLift] }],
  ["exercise order", { exercises: [savedRun, savedLift, savedRepeat] }],
  ["exercise", { exercises: [{ ...savedLift, exerciseId: "6" }, savedRun, savedRepeat] }],
  ["block id", { exercises: [{ ...savedLift, id: input.requestId }, savedRun, savedRepeat] }],
  ["set order", { exercises: [{ ...savedLift, sets: [second, first] }, savedRun, savedRepeat] }],
  ["set count", { exercises: [{ ...savedLift, sets: [first] }, savedRun, savedRepeat] }],
  [
    "weight",
    {
      exercises: [
        { ...savedLift, sets: [{ ...first, weightGrams: null }, second] },
        savedRun,
        savedRepeat,
      ],
    },
  ],
  [
    "reps",
    {
      exercises: [{ ...savedLift, sets: [first, { ...second, reps: 12 }] }, savedRun, savedRepeat],
    },
  ],
  [
    "set id",
    {
      exercises: [
        { ...savedLift, sets: [{ ...first, id: input.requestId }, second] },
        savedRun,
        savedRepeat,
      ],
    },
  ],
  [
    "distance",
    {
      exercises: [
        savedLift,
        { ...savedRun, cardio: { ...run.cardio, distanceMeters: null } },
        savedRepeat,
      ],
    },
  ],
  [
    "duration",
    {
      exercises: [
        savedLift,
        { ...savedRun, cardio: { ...run.cardio, durationMinutes: 25 } },
        savedRepeat,
      ],
    },
  ],
] as const)("does not confirm a different %s", async (_, change) => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ ...plan, ...change })));
  expect(await createPlan(input, "token", signal)).toBe("unavailable");
});

it("reads the selected plan, including goals, without caching session data", async () => {
  const request = vi.fn().mockResolvedValue(Response.json(plan));
  vi.stubGlobal("fetch", request);
  expect(await readPlan(plan.id, signal)).toEqual(plan);
  expect(request).toHaveBeenCalledExactlyOnceWith(
    "/api/v1/workouts/9007199254740993/plan",
    expect.objectContaining({ cache: "no-store", redirect: "error" }),
  );
});

it.each([
  [401, "unauthorized"],
  [404, "unavailable"],
  [503, "unavailable"],
] as const)("handles a failed read with status %i", async (status, result) => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status })));
  expect(await readPlan(plan.id, signal)).toBe(result);
});

it("cancels the request when the calendar dialog closes", async () => {
  const controller = new AbortController();
  const request = vi.fn((_url: string, init: RequestInit) => {
    return new Promise<Response>((_, reject) => {
      init.signal?.addEventListener("abort", () => reject(init.signal?.reason));
    });
  });
  vi.stubGlobal("fetch", request);
  const pending = readPlan(plan.id, controller.signal);
  controller.abort();
  expect(request.mock.calls[0][1].signal?.aborted).toBe(true);
  expect(await pending).toBe("unavailable");
});

it("keeps date-only plans compatible when saving and reading", async () => {
  const empty = { ...plan, name: "", notes: "", exercises: [] };
  vi.stubGlobal(
    "fetch",
    vi.fn().mockImplementation(() => Response.json(empty)),
  );
  const { date, requestId, utcOffsetMinutes } = input;
  expect(await createPlan({ date, requestId, utcOffsetMinutes }, "token", signal)).toBe("saved");
  expect(await readPlan(plan.id, signal)).toEqual(empty);
});

it.each([
  { id: "42" },
  { status: "active" },
  { date: "2096-02-30" },
  { version: 0 },
  { notes: null },
  { name: null },
  { exercises: null },
])("rejects a mismatched or invalid plan %j", async (change) => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ ...plan, ...change })));
  expect(await readPlan(plan.id, signal)).toBe("unavailable");
});

it("does not fetch an invalid plan id", async () => {
  const request = vi.fn();
  vi.stubGlobal("fetch", request);
  expect(await readPlan("../42", signal)).toBe("unavailable");
  expect(request).not.toHaveBeenCalled();
});

it.each([
  ["duplicate block id", [savedLift, savedLift]],
  ["empty name", [{ ...savedLift, name: " " }]],
  ["missing weight convention", [{ ...savedLift, isBodyweight: undefined }]],
  ["missing catalog membership", [{ ...savedRun, isPersonal: undefined }]],
  ["invalid exercise id", [{ ...savedLift, exerciseId: 5 }]],
  ["invalid block id", [{ ...savedLift, id: "1" }]],
  ["both sets and cardio", [{ ...savedRun, sets: [] }]],
  ["missing goals", [{ ...savedRun, cardio: null }]],
  ["duplicate set id", [{ ...savedLift, sets: [first, first] }]],
  ["negative weight", [{ ...savedLift, sets: [{ ...first, weightGrams: -1 }] }]],
  ["missing reps field", [{ ...savedLift, sets: [{ ...first, reps: undefined }] }]],
  ["marked set", [{ ...savedLift, sets: [{ ...first, completed: true }] }]],
  ["marked cardio", [{ ...savedRun, cardio: { ...run.cardio, completed: false } }]],
  ["fractional duration", [{ ...savedRun, cardio: { ...run.cardio, durationMinutes: 1.5 } }]],
  ["zero distance", [{ ...savedRun, cardio: { ...run.cardio, distanceMeters: 0 } }]],
] as const)("rejects an exercise with %s", async (_, exercises) => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ ...plan, exercises })));
  expect(await readPlan(plan.id, signal)).toBe("unavailable");
});

const change = { ...details, utcOffsetMinutes: 180, version: 1, exercises: input.exercises };
it("round-trips saved goals and ids without catalog metadata", () => {
  expect(planGoals(planDraft(plan))).toStrictEqual(input.exercises);
  expect(planGoals(planDraft({ ...plan, exercises: [] }))).toStrictEqual([]);
});

it("updates the selected version without creating another plan", async () => {
  const request = vi.fn().mockResolvedValue(Response.json({ ...plan, version: 2 }));
  vi.stubGlobal("fetch", request);
  expect(await changePlan(plan.id, { method: "PUT", input: change }, "token", signal)).toBe(
    "saved",
  );
  expect(request).toHaveBeenCalledExactlyOnceWith(
    "/api/v1/workouts/" + plan.id + "/plan",
    expect.objectContaining({
      method: "PUT",
      body: JSON.stringify(change),
      headers: expect.objectContaining({ "X-CSRF-Token": "token" }),
    }),
  );
});

it("deletes only the confirmed version", async () => {
  const request = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", request);
  expect(await changePlan(plan.id, { method: "DELETE", version: 1 }, "token", signal)).toBe(
    "saved",
  );
  expect(request).toHaveBeenCalledExactlyOnceWith(
    "/api/v1/workouts/" + plan.id + "/plan?version=1",
    expect.objectContaining({
      method: "DELETE",
      headers: expect.objectContaining({ "X-CSRF-Token": "token" }),
    }),
  );
});

it("verifies the exact saved version and goals after losing the response", async () => {
  const request = vi
    .fn()
    .mockRejectedValueOnce(new Error())
    .mockResolvedValueOnce(Response.json({ ...plan, version: 2 }));
  vi.stubGlobal("fetch", request);
  expect(await changePlan(plan.id, { method: "PUT", input: change }, "token", signal)).toBe(
    "saved",
  );
  expect(request).toHaveBeenCalledTimes(2);
});

it("never silently overwrites edits from another session", async () => {
  const current = { ...plan, version: 2, exercises: [] };
  const request = vi
    .fn()
    .mockResolvedValue(Response.json({ code: "plan_conflict", plan: current }, { status: 409 }));
  vi.stubGlobal("fetch", request);
  expect(await changePlan(plan.id, { method: "PUT", input: change }, "token", signal)).toBe(
    "conflict",
  );
  expect(request).toHaveBeenCalledTimes(1);
});

it("reconciles an unacknowledged deletion with the owner's plan endpoint", async () => {
  const request = vi
    .fn()
    .mockRejectedValueOnce(new Error())
    .mockResolvedValueOnce(Response.json({ code: "workout_not_found" }, { status: 404 }));
  vi.stubGlobal("fetch", request);
  expect(await changePlan(plan.id, { method: "DELETE", version: 1 }, "token", signal)).toBe(
    "saved",
  );
  expect(request.mock.calls[1][0]).toBe("/api/v1/workouts/" + plan.id + "/plan");
});

it.each([200, 201])(
  "starts a saved plan without sending the original date or goals on %i",
  async (status) => {
    const workout = {
      ...details,
      id: "42",
      date: "2096-04-06",
      startedAt: "2096-04-06T09:00:00+03:00",
      sourcePlan: { date: details.date, name: details.name },
      planGoals: input.exercises,
      status: "active",
      version: 1,
      exercises: [],
    };
    const request = vi.fn().mockResolvedValue(Response.json(workout, { status }));
    vi.stubGlobal("fetch", request);
    expect(await startFromRecord(plan, "token", signal)).toEqual(workout);
    expect(request).toHaveBeenCalledExactlyOnceWith(
      "/api/v1/workouts/9007199254740993/plan/start",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ version: 1, utcOffsetMinutes: -new Date().getTimezoneOffset() }),
        headers: expect.objectContaining({ "X-CSRF-Token": "token" }),
      }),
    );
  },
);

it.each(["workout_active", "plan_changed", "plan_exercise_changed"])(
  "recognizes %s on a conflicting start",
  async (code) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ code }, { status: 409 })));
    expect(await startFromRecord(plan, "token", signal)).toBe(code);
  },
);

it("rejects invalid source details when starting a plan", async () => {
  const workout = {
    ...details,
    id: "42",
    status: "active",
    startedAt: "2096-04-05T09:00:00Z",
    version: 1,
    exercises: [],
    planGoals: [],
  };
  for (const sourcePlan of [
    null,
    { date: "2096-02-31", name: "" },
    { date: details.date },
    { date: details.date, name: "а".repeat(101) },
  ]) {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ ...workout, sourcePlan })));
    expect(await startFromRecord(plan, "token", signal)).toBe("unavailable");
  }
});

it("rejects malformed or ambiguous goals when opening a recording", async () => {
  const workout = {
    ...details,
    id: "42",
    status: "active",
    startedAt: "2096-04-05T09:00:00Z",
    version: 2,
    exercises: [],
  };
  for (const planGoals of [
    null,
    [null],
    [lift, lift],
    [{ ...run, cardio: { ...run.cardio, completed: true } }],
    [{ ...lift, sets: [lift.sets[0], lift.sets[0]] }],
  ]) {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ ...workout, planGoals })));
    expect(await startFromRecord(plan, "token", signal)).toBe("unavailable");
  }
});

it("prepares every goal for a move and refuses to overwrite a newer plan", async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce(Response.json(plan))
    .mockResolvedValueOnce(Response.json({ ...plan, version: 2, name: "Другой план" }));
  vi.stubGlobal("fetch", request);
  expect(await readPlanForMove(plan, signal)).toEqual({
    version: 1,
    name: details.name,
    notes: details.notes,
    exercises: input.exercises,
  });
  expect(await readPlanForMove(plan, signal)).toBe("conflict");
});
