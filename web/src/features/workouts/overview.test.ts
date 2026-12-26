import { afterEach, expect, it, vi } from "vitest";
import type { ActiveWorkout } from "./api";
import {
  activeProgress,
  completedMetrics,
  homeState,
  overviewMetrics,
  readOverview,
} from "./overview";

const date = "2024-02-29";
const id = "9007199254740993";
const exercise = { name: "Бег", setCount: 0, durationMinutes: 20, distanceMeters: 3000 };
const plan = { id, version: 1, name: "Утро", exercises: [exercise] };
const run = { ...exercise, position: 2, distanceMeters: null, sets: [] };
const strength = {
  position: 1,
  name: "Жим штанги лёжа",
  type: "strength",
  setCount: 3,
  completedSetCount: 2,
  cardioCompleted: false,
} as const;
const cardio = {
  ...strength,
  position: 2,
  name: "Бег",
  type: "cardio",
  setCount: 0,
  completedSetCount: 0,
} as const;
const active = {
  id: "9",
  name: "Грудь и кардио",
  version: 3,
  date: "2024-02-28",
  startedAt: "2024-02-28T15:00:00Z",
  exercises: [strength, cardio],
};
const completed = { id, version: 4, name: "", date: "2020-02-29", exercises: [run] };
const emptyWeek = { completedCount: 0, plannedCount: 0, days: [] };
const empty = {
  date,
  hasActiveWorkout: false,
  activeWorkout: null,
  plannedCount: 0,
  plans: [],
  lastCompletedId: null,
  lastCompleted: null,
  week: emptyWeek,
};

it.each([
  [true, 2, id, "active"],
  [true, 1, null, "active"],
  [true, 0, id, "active"],
  [true, 0, null, "active"],
  [false, 2, id, "planned"],
  [false, 1, null, "planned"],
  [false, 0, id, "completed"],
  [false, 0, null, "first"],
] as const)(
  "chooses the main action for active=%s, plans=%i, last=%s",
  (hasActiveWorkout, plannedCount, lastCompletedId, expected) => {
    const lastCompleted = lastCompletedId ? completed : null;
    const state = homeState({
      ...empty,
      hasActiveWorkout,
      activeWorkout: hasActiveWorkout ? active : null,
      plannedCount,
      lastCompletedId,
      lastCompleted,
    });
    if (expected === "active") expect(state).toEqual({ kind: expected, record: active });
    else if (expected === "completed") expect(state).toEqual({ kind: expected, record: completed });
    else expect(state).toEqual({ kind: expected });
  },
);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it.each([
  [{ ...strength, completedSetCount: 0 }, "0 из 3"],
  [strength, "2 из 3"],
  [{ ...strength, completedSetCount: 3 }, "3 из 3"],
  [{ ...strength, setCount: 0, completedSetCount: 0 }, "Впереди"],
  [cardio, "Впереди"],
  [{ ...cardio, cardioCompleted: true }, "Готово"],
] as const)("shows progress for %j", (exercise, expected) => {
  expect(activeProgress(exercise)).toBe(expected);
});

it("summarizes each completed set, keeping zero distinct from a missing weight", () => {
  expect(
    completedMetrics({
      ...run,
      durationMinutes: null,
      setCount: 3,
      sets: [
        { number: 1, weightGrams: 62750, reps: 12 },
        { number: 3, weightGrams: 0, reps: 10 },
        { number: 4, weightGrams: null, reps: 8 },
      ],
    }),
  ).toBe("62,75 × 12 · 0 × 10 · — × 8");
  expect(completedMetrics({ ...run, distanceMeters: 3000 })).toBe("20 мин · 3 км");
});

it("uses a newer save only for the same active workout", () => {
  const data = { ...empty, hasActiveWorkout: true, activeWorkout: active };
  const saved = {
    id: active.id,
    version: 4,
    status: "active",
    name: "Вечер",
    notes: "",
    date,
    startedAt: "2024-02-28T15:00:00Z",
    exercises: [
      {
        id: "10000000-0000-4000-8000-000000000001",
        exercise: { id: "33", type: "cardio", name: "Бег", isPersonal: false },
        sets: [],
        cardio: { durationMinutes: 10, distanceMeters: null, completed: true },
      },
    ],
  } satisfies ActiveWorkout;
  expect(homeState(data, saved)).toEqual({
    kind: "active",
    record: {
      id: active.id,
      name: "Вечер",
      version: 4,
      date,
      startedAt: saved.startedAt,
      exercises: [{ ...cardio, position: 1, cardioCompleted: true }],
    },
  });
  for (const other of [
    { ...saved, id: "10" },
    { ...saved, version: 3 },
    { ...saved, version: 2 },
  ])
    expect(homeState(data, other)).toEqual({ kind: "active", record: active });
  expect(homeState(empty, saved)).toEqual({ kind: "first" });
});

it("uses the draft date during a slow save, including dates after the start day", () => {
  vi.useFakeTimers({ now: new Date("2024-02-29T22:30:00Z") });
  const record = { ...active, startedAt: "2024-02-28T15:00:00+03:00" };
  const data = { ...empty, hasActiveWorkout: true, activeWorkout: record };
  for (const date of ["2024-02-15", "2024-02-29", "2024-03-01"]) {
    expect(homeState(data, undefined, { id: active.id, date })).toEqual({
      kind: "active",
      record: { ...record, date },
    });
  }
  const draft = { id: active.id, date: "2024-02-15" };
  for (const other of [
    { ...draft, id: "10" },
    { ...draft, date: "" },
    { ...draft, date: "2024-03-02" },
  ]) {
    expect(homeState(data, undefined, other)).toEqual({ kind: "active", record });
  }
});

it("restores the original start day as soon as the draft date is changed back", () => {
  vi.useFakeTimers({ now: new Date("2024-03-01T22:30:00Z") });
  const data = {
    ...empty,
    hasActiveWorkout: true,
    activeWorkout: { ...active, date: "2024-02-15" },
  };
  expect(homeState(data, undefined, active)).toEqual({ kind: "active", record: active });
});

it("loads a fresh overview for the local day and preserves large identifiers", async () => {
  const data = { ...empty, lastCompletedId: id, lastCompleted: completed };
  const fetcher = vi.fn().mockResolvedValue(Response.json(data));
  vi.stubGlobal("fetch", fetcher);
  expect(await readOverview(date, new AbortController().signal)).toEqual(data);
  expect(fetcher).toHaveBeenCalledWith(
    "/api/v1/workouts/overview?date=2024-02-29",
    expect.objectContaining({
      cache: "no-store",
      redirect: "error",
      signal: expect.any(AbortSignal),
    }),
  );
});

const monday = { date: "2024-02-26", completedCount: 2, plannedCount: 0 };
const today = { date, completedCount: 1, plannedCount: 1 };
const sunday = { date: "2024-03-03", completedCount: 0, plannedCount: 2 };
const week = { completedCount: 3, plannedCount: 3, days: [monday, today, sunday] };

const planned = {
  ...empty,
  lastCompletedId: "7",
  lastCompleted: { ...completed, id: "7", date },
  plannedCount: 1,
  week,
  plans: [plan],
};

it.each([active, { ...active, exercises: [] }])(
  "accepts active records from a different day",
  async (activeWorkout) => {
    const data = { ...planned, hasActiveWorkout: true, activeWorkout };
    vi.stubGlobal("fetch", async () => Response.json(data));
    expect(await readOverview(date, new AbortController().signal)).toEqual(data);
  },
);

it.for([
  { activeWorkout: active },
  { hasActiveWorkout: true },
  { activeWorkout: undefined },
  ...[
    { ...active, date: "2024-02-30" },
    { ...active, version: 0 },
    { ...active, exercises: [strength, strength] },
    { ...active, exercises: [{ ...strength, completedSetCount: 4 }] },
    { ...active, exercises: [{ ...strength, completedSetCount: -1 }] },
    { ...active, exercises: [{ ...strength, cardioCompleted: true }] },
    { ...active, exercises: [strength, { ...cardio, setCount: 1 }] },
    { ...active, exercises: [strength, { ...cardio, cardioCompleted: "true" }] },
  ].map((activeWorkout) => ({ hasActiveWorkout: true, activeWorkout })),
])("rejects inconsistent active workout progress %j", async (fields) => {
  vi.stubGlobal("fetch", async () => Response.json({ ...empty, ...fields }));
  expect(await readOverview(date, new AbortController().signal)).toBe("unavailable");
});

it.for([
  undefined,
  null,
  { ...completed, id: "8" },
  { ...completed, version: 0 },
  { ...completed, date: "2023-02-29" },
  { ...completed, name: null },
  { ...completed, exercises: [] },
  { ...completed, exercises: [run, run] },
  { ...completed, exercises: [{ ...run, position: 0 }] },
  { ...completed, exercises: [{ ...run, durationMinutes: null }] },
  { ...completed, exercises: [{ ...run, setCount: 3 }] },
  { ...completed, exercises: [{ ...run, distanceMeters: 0 }] },
  { ...completed, exercises: [{ ...run, sets: [{ number: 1, weightGrams: null, reps: 8 }] }] },
  { ...completed, exercises: [{ ...run, sets: undefined }] },
])("rejects an inconsistent repeat source %j", async (lastCompleted) => {
  const data = { ...empty, lastCompletedId: id, lastCompleted };
  vi.stubGlobal("fetch", async () => Response.json(data));
  expect(await readOverview(date, new AbortController().signal)).toBe("unavailable");
});

it.each([
  [1, null, null, "1 подход"],
  [3, null, null, "3 подхода"],
  [11, null, null, "11 подходов"],
  [0, 20, 3000, "20 мин · 3 км"],
  [0, null, 1250, "1,25 км"],
  [0, 30, null, "30 мин"],
  [0, null, null, ""],
] as const)(
  "formats %s sets, %s minutes and %s meters",
  (setCount, durationMinutes, distanceMeters, expected) => {
    expect(overviewMetrics({ ...exercise, setCount, durationMinutes, distanceMeters })).toBe(
      expected,
    );
  },
);

it("accepts a week spanning two months and keeps today's plans separate", async () => {
  vi.stubGlobal("fetch", async () => Response.json(planned));
  expect(await readOverview(date, new AbortController().signal)).toEqual(planned);
});

it.for([
  undefined,
  null,
  [],
  [plan, plan],
  [{ ...plan, id: "../1" }],
  [{ ...plan, version: 0 }],
  [{ ...plan, name: null }],
  [{ ...plan, exercises: null }],
  [{ ...plan, exercises: [{ ...exercise, name: "" }] }],
  [{ ...plan, exercises: [{ ...exercise, name: "а".repeat(101) }] }],
  [{ ...plan, exercises: [{ ...exercise, setCount: -1 }] }],
  [{ ...plan, exercises: [{ ...exercise, durationMinutes: 0 }] }],
  [{ ...plan, exercises: [{ ...exercise, distanceMeters: "3000" }] }],
])("rejects missing or inconsistent plans %j", async (plans) => {
  vi.stubGlobal("fetch", async () => Response.json({ ...planned, plans }));
  expect(await readOverview(date, new AbortController().signal)).toBe("unavailable");
});

it.each([
  undefined,
  null,
  { ...week, days: null },
  { ...week, plannedCount: 2 },
  { ...week, completedCount: 4 },
  { ...week, days: [today, monday, sunday] },
  { ...week, days: [monday, today, { ...sunday, date }] },
  { ...week, days: [{ ...monday, date: "2024-02-25" }, today, sunday] },
  { ...week, days: [monday, today, { ...sunday, date: "2024-03-04" }] },
  { ...week, days: [monday, today, { ...sunday, date: "2024-02-30" }] },
  { ...week, days: [monday, { ...today, date: "2024-02-28" }, sunday] },
  {
    ...week,
    days: [monday, today, { date: "2024-03-01", completedCount: 0, plannedCount: 0 }, sunday],
  },
  { ...week, days: [{ ...monday, completedCount: -1 }, { ...today, completedCount: 4 }, sunday] },
])("rejects an invalid or inconsistent week %j", async (week) => {
  const data = { ...planned, week };
  vi.stubGlobal("fetch", async () => Response.json(data));
  expect(await readOverview(date, new AbortController().signal)).toBe("unavailable");
});

it.each([
  null,
  {},
  { ...empty, date: "2024-03-01" },
  { ...empty, hasActiveWorkout: "false" },
  { ...empty, plannedCount: -1 },
  { ...empty, plannedCount: 1.5 },
  { ...empty, plannedCount: 1 },
  { ...empty, plannedCount: 1, week },
  { ...empty, lastCompletedId: undefined },
  { ...empty, lastCompletedId: 42 },
  { ...empty, lastCompletedId: "../42" },
  { ...empty, lastCompleted: completed },
  { ...empty, lastCompleted: undefined },
])("rejects an incomplete, invalid or stale overview %j", async (data) => {
  vi.stubGlobal("fetch", async () => Response.json(data));
  expect(await readOverview(date, new AbortController().signal)).toBe("unavailable");
});

it("distinguishes an expired session from a failed request", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockRejectedValueOnce(new Error("offline")),
  );
  const signal = new AbortController().signal;
  expect(await readOverview(date, signal)).toBe("unauthorized");
  expect(await readOverview(date, signal)).toBe("unavailable");
});
