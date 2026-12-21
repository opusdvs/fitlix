import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ActiveWorkout } from "./api";
import { change, clean, nextSave, restoreDrafts, settle } from "./editor";
import { openDrafts, clearDrafts, clearWorkoutDrafts, hasDrafts } from "./draft-storage";

const workout: ActiveWorkout = {
  id: "17",
  name: "",
  date: "2026-03-19",
  notes: "",
  status: "active",
  version: 3,
  startedAt: "2026-03-19T13:00:00Z",
  exercises: [
    {
      id: "10000000-0000-4000-8000-000000000001",
      exercise: { id: "1", name: "Бег", type: "cardio", isPersonal: false },
      sets: [],
      cardio: { durationMinutes: 21, distanceMeters: null, completed: true },
    },
    {
      id: "10000000-0000-4000-8000-000000000002",
      exercise: {
        id: "2",
        name: "Приседания",
        type: "strength",
        muscleGroup: "legs",
        isPersonal: false,
      },
      sets: [
        {
          id: "20000000-0000-4000-8000-000000000002",
          weightGrams: 2500,
          reps: 12,
          completed: true,
        },
      ],
    },
  ],
};

const data = new Map<string, string>();
beforeEach(() => {
  data.clear();
  vi.stubGlobal("localStorage", {
    get length() {
      return data.size;
    },
    key: (i: number) => Array.from(data.keys())[i] ?? null,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
    removeItem: (key: string) => data.delete(key),
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

async function read(userId = "1", id = workout.id) {
  const controller = new AbortController();
  const store = await openDrafts(userId, id, controller.signal);
  controller.abort();
  return store.entries;
}

it("keeps the in-flight PUT and the latest mixed workout only for its owner and workout", async () => {
  const tab = new AbortController();
  const store = await openDrafts("1", workout.id, tab.signal);
  const local = change(clean(workout), { notes: "Сложно" });
  const sent = nextSave(local);
  const [run, squat] = workout.exercises;
  const edited = change(
    { ...local, status: "saving", sent },
    {
      date: "",
      name: "Среда",
      exercises: [
        { ...squat, sets: [{ ...squat.sets[0], weightGrams: "12," }] },
        { ...run, cardio: { ...run.cardio!, distanceMeters: "1." } },
      ],
    },
  );
  expect(store.save(edited)).toBe(true);
  tab.abort();
  expect(await read("2")).toEqual([]);
  expect(await read("1", "18")).toEqual([]);
  expect(await read()).toEqual([
    { confirmed: workout, draft: edited.draft, sent, conflict: false },
  ]);
});

it("detects valid drafts for logout without taking ownership or changing storage", async () => {
  const tab = new AbortController();
  const store = await openDrafts("11", workout.id, tab.signal);
  expect(hasDrafts("11")).toBe(false);
  store.save(change(clean(workout), { notes: "Ещё не сохранено" }));
  const before = new Map(data);
  expect(hasDrafts("11")).toBe(true);
  expect(hasDrafts("1")).toBe(false);
  expect(data).toEqual(before);
  tab.abort();
  expect(hasDrafts("11")).toBe(true);
  await expect.poll(() => read("11")).toHaveLength(1);
  const key = Array.from(data.keys()).find((key) => data.get(key)?.includes("Ещё не сохранено"))!;
  data.set(key, "{");
  expect(hasDrafts("11")).toBe(false);
  vi.stubGlobal("localStorage", undefined);
  expect(hasDrafts("11")).toBe(false);
});

it("leases each live draft to one tab and lets one returning editor recover both", async () => {
  const a = new AbortController();
  const b = new AbortController();
  try {
    const first = await openDrafts("1", workout.id, a.signal);
    first.save(change(clean(workout), { notes: "Первая" }));
    const second = await openDrafts("1", workout.id, b.signal);
    expect(second.entries).toEqual([]);
    expect(await first.hasDraftInAnotherTab()).toBe(false);
    expect(await second.hasDraftInAnotherTab()).toBe(true);
    second.save(change(clean(workout), { notes: "Вторая" }));
    expect(await first.hasDraftInAnotherTab()).toBe(true);
    expect(await read()).toEqual([]);
  } finally {
    a.abort();
    b.abort();
  }
  await expect
    .poll(async () => (await read()).map(({ draft }) => draft.notes).sort())
    .toEqual(["Вторая", "Первая"]);
});

it("removes only the signed-out account and prevents late writes by its tabs", async () => {
  const tab = new AbortController();
  const old = await openDrafts("1", workout.id, tab.signal);
  const other = await openDrafts("11", workout.id, tab.signal);
  const edited = change(clean(workout), { notes: "Запись" });
  old.save(edited);
  other.save(edited);
  clearDrafts("1");
  expect(old.save(edited)).toBe(false);
  tab.abort();
  expect(await read()).toEqual([]);
  await expect.poll(() => read("11")).toHaveLength(1);
});

it("ignores malformed data and reports failed writes without dropping a previous draft", async () => {
  const tab = new AbortController();
  const store = await openDrafts("1", workout.id, tab.signal);
  const edited = change(clean(workout), { notes: "Замечание" });
  store.save(edited);
  localStorage.setItem = () => {
    throw new Error("Quota exceeded");
  };
  expect(store.save(change(edited, { name: "Правка" }))).toBe(false);
  tab.abort();
  await expect.poll(async () => (await read())[0]?.draft.notes).toBe("Замечание");
  const key = Array.from(data.keys()).find((key) => data.get(key)?.includes("Замечание"))!;
  data.set(key, "{");
  expect(await read()).toEqual([]);
});

it("waits for manual retry after reopening an explicitly forbidden edit", async () => {
  const tab = new AbortController();
  const store = await openDrafts("1", workout.id, tab.signal);
  const edited = change(clean(workout), { notes: "Снова в аккаунте" });
  store.save(settle(edited, nextSave(edited), "forbidden"));
  tab.abort();
  await expect.poll(async () => restoreDrafts(await read(), workout).status).toBe("forbidden");
});

it("invalidates a pending write if logout races with setItem", async () => {
  const tab = new AbortController();
  const store = await openDrafts("1", workout.id, tab.signal);
  const setItem = localStorage.setItem;
  localStorage.setItem = (key, value) => {
    clearDrafts("1");
    setItem(key, value);
  };
  expect(store.save(change(clean(workout), { notes: "Не сохранять" }))).toBe(false);
  tab.abort();
  expect(Array.from(data.values()).join()).not.toContain("Не сохранять");
});

it("detects unreviewed drafts of this workout even after the other tab closes", async () => {
  const here = new AbortController();
  const there = new AbortController();
  const store = await openDrafts("1", workout.id, here.signal);
  const edited = change(clean(workout), { notes: "Правки" });
  store.save(edited);
  const foreign = await openDrafts("2", workout.id, there.signal);
  foreign.save(edited);
  expect(store.hasOtherDraft()).toBe(false);
  const other = await openDrafts("1", workout.id, there.signal);
  other.save(edited);
  expect(store.hasOtherDraft()).toBe(true);
  there.abort();
  expect(store.hasOtherDraft()).toBe(true);
  here.abort();
});

it("removes all drafts after completion or cancellation and prevents late writes only for that workout", async () => {
  const tab = new AbortController();
  const old = await openDrafts("1", workout.id, tab.signal);
  const second = await openDrafts("1", workout.id, tab.signal);
  const next = await openDrafts("1", "18", tab.signal);
  const other = await openDrafts("2", workout.id, tab.signal);
  const edited = change(clean(workout), { notes: "Запись" });
  old.save(edited);
  second.save(edited);
  other.save(edited);
  clearWorkoutDrafts("1", workout.id);
  expect(old.save(edited)).toBe(false);
  expect(second.save(edited)).toBe(false);
  expect(hasDrafts("1")).toBe(false);
  expect(next.save(change(clean({ ...workout, id: "18" }), { notes: "Другая запись" }))).toBe(true);
  tab.abort();
  expect(await read()).toEqual([]);
  await expect.poll(() => read("1", "18")).toHaveLength(1);
  await expect.poll(() => read("2")).toHaveLength(1);
});
