import { expect, it } from "vitest";
import type { ActiveWorkout, WorkoutExercise } from "./api";
import {
  clean,
  change,
  nextSave,
  scheduledSave,
  settle,
  catalogChange,
  recoverStart,
  restoreDrafts,
} from "./editor";

const run = { id: "33", type: "cardio", name: "Бег", isPersonal: false } as const;
const a: WorkoutExercise = { id: "10000000-0000-4000-8000-000000000001", exercise: run, sets: [] };
const b: WorkoutExercise = { ...a, id: "10000000-0000-4000-8000-000000000002" };
const initial: ActiveWorkout = {
  id: "1",
  name: "",
  notes: "",
  status: "active",
  date: "2026-01-01",
  version: 1,
  startedAt: "2026-01-01T10:00:00Z",
  exercises: [a, b],
};

it("pauses queued edits during cancellation without discarding the draft", () => {
  const edited = change(clean(initial), { notes: "Первая" });
  const sent = nextSave(edited);
  const pending = change({ ...edited, sent, status: "saving" }, { notes: "Вторая" }, 700);
  const saved = settle(pending, sent, { ...sent.workout, version: 2 });
  expect(scheduledSave(saved, true, Date.parse(initial.startedAt))).toBeNull();
  expect(saved.draft.notes).toBe("Вторая");
  expect(scheduledSave(saved, false, Date.parse(initial.startedAt))?.sent.workout).toMatchObject({
    version: 2,
    notes: "Вторая",
  });
});

it("saves a move immediately while keeping pending text and later edits through a lost reply", () => {
  const edited = change(clean(initial), { notes: "Пауза" }, 700);
  const moved = change(edited, { exercises: [b, a] });
  const sent = nextSave(moved);
  expect(sent.section).toBe("exercises");
  expect(sent.workout).toEqual({ ...initial, exercises: [b, a] });
  const latest = change({ ...moved, status: "checking", sent }, { exercises: [a] });
  const retry = settle(latest, sent, { ...initial, exercises: [b, a], version: 2 });
  expect(retry.status).toBe("changed");
  expect(retry.due).toBe(700);
  const removal = nextSave(retry);
  expect(removal.workout).toEqual({ ...initial, version: 2, exercises: [a] });
  const after = settle(retry, removal, { ...removal.workout, version: 3 });
  const text = nextSave(after);
  expect(text.section).toBe("details");
  expect(text.workout).toEqual({ ...initial, exercises: [a], version: 3, notes: "Пауза" });
  expect(settle(after, text, { ...text.workout, version: 4 }).status).toBe("saved");
});

it("preserves a conflicting order and the latest unrelated notes from another session", () => {
  const local = change(clean(initial), { exercises: [b, a] });
  const remote = { ...initial, version: 2, notes: "Дома", exercises: [b] };
  const conflict = settle(local, nextSave(local), { conflict: remote });
  expect(conflict.status).toBe("conflict");
  expect(conflict.confirmed).toEqual(remote);
  expect(conflict.draft).toEqual({ ...remote, exercises: [b, a] });
});

it("does not undo a catalog edit when an older workout response arrives", () => {
  const edited = change(clean(initial), { notes: "Пауза" });
  const sent = nextSave(edited);
  const rename = (items: WorkoutExercise[]) =>
    items.map((block) => ({ ...block, exercise: { ...block.exercise, name: "Спринт" } }));
  const renamed = catalogChange({ ...edited, status: "saving", sent }, rename);
  const saved = settle(renamed, sent, { ...sent.workout, version: 2 });
  expect(saved.draft.exercises.map((block) => block.exercise.name)).toEqual(["Спринт", "Спринт"]);
  expect(saved.status).toBe("saved");
  const removed = catalogChange(renamed, () => []);
  const done = settle(removed, sent, { ...sent.workout, version: 2 });
  expect(done.confirmed.exercises).toEqual([]);
  expect(done.status).toBe("saved");
});

const squat: WorkoutExercise = {
  ...a,
  exercise: {
    id: "1",
    type: "strength",
    name: "Приседания",
    muscleGroup: "legs",
    isPersonal: false,
  },
};
const set = {
  id: "20000000-0000-4000-8000-000000000001",
  weightGrams: 0,
  reps: null,
  completed: false,
};
const selected = { ...squat, sets: [set] };
const workout = { ...initial, exercises: [selected, b] };

it("restores local results from an older draft with the source plan and goals from the account", () => {
  const remote = {
    ...workout,
    sourcePlan: { name: "Утро", date: "2025-12-31" },
    planGoals: [
      { id: selected.id, exerciseId: "1", sets: [{ id: set.id, weightGrams: 1250, reps: 12 }] },
    ],
  };
  const exercises = [{ ...selected, sets: [{ ...set, reps: 9 }] }, b];
  const local = change(clean(workout), { exercises });
  const restored = restoreDrafts([{ ...local, conflict: false }], remote);
  expect(restored.status).toBe("changed");
  expect(restored.draft).toEqual({ ...remote, exercises });
});

it("saves a mark on its own and keeps a later uncheck through a lost response", () => {
  const ready = { ...selected, sets: [{ ...set, reps: 8 }] };
  const done = { ...selected, sets: [{ ...set, reps: 8, completed: true }] };
  const base = clean({ ...workout, exercises: [ready, b] });
  const marked = change(base, { exercises: [done, b] });
  const sent = nextSave(marked);
  expect(sent.section).toBe("exercises");
  expect(sent.workout.exercises).toEqual([done, b]);
  const remote = { ...sent.workout, version: 2 };
  const checking = { ...marked, status: "checking" as const, sent };
  const unchecked = change(checking, { exercises: [ready, b] });
  const retry = nextSave(settle(unchecked, sent, remote));
  expect(retry.section).toBe("exercises");
  expect(retry.workout).toEqual({ ...remote, exercises: [ready, b] });
});

it("keeps a mark from another device when resolving a local reorder", () => {
  const ready = { ...selected, sets: [{ ...set, reps: 8 }] };
  const done = { ...selected, sets: [{ ...set, reps: 8, completed: true }] };
  const base = clean({ ...workout, exercises: [ready, b] });
  const remote = { ...workout, exercises: [done, b], version: 2 };
  const moved = change(base, { exercises: [b, ready] });
  const conflict = settle(moved, nextSave(moved), { conflict: remote });
  expect(conflict.status).toBe("conflict");
  expect(conflict.draft.exercises).toEqual([b, done]);
});

it("only sends a mark with a valid repetition count while correcting a set", () => {
  const editing = {
    ...selected,
    sets: [{ ...set, reps: "0", weightGrams: 2500, completed: true }],
  };
  const draft = { exercises: [editing, b] };
  const pending = nextSave(change(clean(workout), draft));
  expect(pending.workout.exercises[0].sets).toEqual([{ ...set, weightGrams: 2500 }]);
  const done = { ...set, reps: 8, completed: true };
  const saved = clean({ ...workout, exercises: [{ ...selected, sets: [done] }, b] });
  const corrected = nextSave(change(saved, draft));
  expect(corrected.workout.exercises[0].sets).toEqual([{ ...done, weightGrams: 2500 }]);
});

it("saves changes to sets independently of block order, retaining incomplete input during retries", () => {
  const local = { ...selected, sets: [{ ...set, weightGrams: "12,", reps: 4 }] };
  const editor = change(clean(workout), { exercises: [local, b] }, 700);
  const sent = nextSave(editor);
  expect(sent.section).toBe("exercises");
  expect(sent.workout.exercises[0].sets).toEqual([{ ...set, reps: 4 }]);
  const remote = { ...sent.workout, version: 2 };
  const checked = settle({ ...editor, status: "checking", sent }, sent, remote);
  expect(checked.draft.exercises[0]).toEqual(local);
  expect(checked.status).toBe("changed");
  const fixed = change(checked, {
    exercises: [{ ...selected, sets: [{ ...set, weightGrams: 12500, reps: 4 }] }, b],
  });
  const put = nextSave(fixed);
  expect(put.workout.version).toBe(2);
  const deleted = change({ ...fixed, status: "saving", sent: put }, { exercises: [squat, b] });
  const next = settle(deleted, put, { ...put.workout, version: 3 });
  expect(nextSave(next).workout.exercises[0].sets).toEqual([]);
  expect(nextSave(next).section).toBe("exercises");
});

it("recovers edits made after losing the start response without duplicating matching blocks", () => {
  const local = [{ ...selected, sets: [{ ...set, reps: 8 }] }, b];
  const retry = recoverStart(workout, workout.exercises, local);
  expect(retry?.status).toBe("changed");
  expect(retry?.draft.exercises).toEqual(local);
  const remote = { ...workout, version: 2, exercises: [{ ...selected, sets: [] }, b] };
  expect(recoverStart(remote, workout.exercises, local)?.status).toBe("conflict");
  expect(recoverStart(remote, workout.exercises, workout.exercises)?.draft).toEqual(remote);
  expect(recoverStart({ ...workout, exercises: [] }, workout.exercises, local)).toBeNull();
});

it("keeps the other device's sets when resolving a local reorder", () => {
  const local = change(clean(workout), { exercises: [b, selected] });
  const remote = { ...workout, version: 2, exercises: [squat, b] };
  const conflict = settle(local, nextSave(local), { conflict: remote });
  expect(conflict.status).toBe("conflict");
  expect(conflict.draft.exercises).toEqual([b, squat]);
});

it("saves time and completion without losing an unfinished distance after a lost response", () => {
  const prior = { durationMinutes: 20, distanceMeters: 3000, completed: false };
  const draft = {
    ...a,
    cardio: { ...prior, durationMinutes: 21, distanceMeters: "3,", completed: true },
  };
  const base = { ...initial, exercises: [{ ...a, cardio: prior }, b] };
  const local = change(clean(base), { exercises: [draft, b] }, 700);
  const sent = nextSave(local);
  expect(sent.section).toBe("exercises");
  expect(sent.workout.exercises[0].cardio).toEqual({
    durationMinutes: 21,
    distanceMeters: 3000,
    completed: true,
  });
  const result = settle({ ...local, status: "checking", sent }, sent, {
    ...sent.workout,
    version: 2,
  });
  expect(result.draft.exercises[0]).toEqual(draft);
  expect(result.status).toBe("changed");
  const fixed = { ...draft, cardio: { ...draft.cardio, distanceMeters: 3250 } };
  const next = nextSave(change(result, { exercises: [fixed, b] }));
  expect(next.workout).toMatchObject({ version: 2, exercises: [fixed, b] });
});

it("keeps local cardio edits and remote marks on other occurrences through a reorder", () => {
  const timed = { durationMinutes: 10, distanceMeters: null, completed: false };
  const first = { ...a, cardio: timed };
  const second = { ...b, cardio: timed };
  const base = { ...initial, exercises: [first, second] };
  const edited = { ...first, cardio: { ...timed, durationMinutes: 11 } };
  const marked = { ...second, cardio: { ...timed, completed: true } };
  const local = change(clean(base), { exercises: [second, edited] });
  const remote = { ...base, exercises: [first, marked], version: 2 };
  const conflict = settle(local, nextSave(local), { conflict: remote });
  expect(conflict.status).toBe("conflict");
  expect(conflict.draft.exercises).toEqual([marked, edited]);
});

it("restores only later edits when the server accepted a PUT before the tab closed", () => {
  const local = change(clean(workout), { notes: "Первая запись" });
  const sent = nextSave(local);
  const remote = { ...sent.workout, version: 2 };
  const entry = { ...local, sent, conflict: false };
  expect(restoreDrafts([entry], remote)).toEqual(clean(remote, "saved"));
  const edited = { ...entry, draft: { ...local.draft, notes: "Вторая запись" } };
  const restored = restoreDrafts([edited], remote);
  expect(restored.status).toBe("changed");
  expect(nextSave(restored).workout).toEqual({ ...remote, notes: "Вторая запись" });
});

it("does not autosave a previously unresolved conflict, even after reopening twice", () => {
  const local = change(clean(initial), { notes: "Дома" });
  const remote = { ...initial, version: 2, notes: "В зале" };
  const restored = restoreDrafts([{ ...local, conflict: false }], remote);
  expect(restored.status).toBe("conflict");
  expect(restoreDrafts([{ ...restored, conflict: true }], remote).status).toBe("conflict");
});

it("requires a choice for distinct drafts but resumes identical edits automatically", () => {
  const first = { ...change(clean(initial), { date: "2025-12-30" }), conflict: false };
  const second = { ...change(clean(initial), { date: "2025-12-31" }), conflict: false };
  expect(restoreDrafts([first, first], initial).status).toBe("changed");
  const restored = restoreDrafts([first, second, first], initial);
  expect(restored).toMatchObject({
    status: "conflict",
    confirmed: initial,
    draft: first.draft,
    alternatives: [second.draft],
  });
});

it("does not replay a lost PUT that another editor reverted in a newer version", () => {
  const local = change(clean(workout), { notes: "Передумал" });
  const remote = { ...workout, version: 5 };
  const entry = { ...local, conflict: false, sent: nextSave(local) };
  expect(restoreDrafts([entry], remote).status).toBe("conflict");
});

it("keeps local undo when the other section changed after the lost PUT", () => {
  const notes = { ...workout, notes: "Заметка" };
  const list = { ...workout, exercises: [b] };
  const remote = { ...list, notes: "Заметка", version: 3 };
  for (const [sentDraft, expected] of [
    [notes, list],
    [list, notes],
  ]) {
    const sent = nextSave({ ...clean(workout), draft: sentDraft });
    const entry = { ...clean(workout), sent, conflict: false };
    expect(restoreDrafts([entry], remote)).toMatchObject({
      status: "conflict",
      draft: { ...expected, version: 3 },
      confirmed: remote,
    });
  }
});

it("takes the repeat source from the account when restoring local results", () => {
  const sourceWorkout = { id: "99", version: 4, date: "2025-12-31" };
  const local = change(clean(workout), { notes: "Темп" });
  const restored = restoreDrafts([{ ...local, conflict: false }], { ...workout, sourceWorkout });
  expect(restored.draft.sourceWorkout).toEqual(sourceWorkout);
  expect(restored.draft.notes).toBe("Темп");
});

it("refreshes previous results from the account while preserving pending edits and resolving conflicts", () => {
  const hint = {
    blockId: selected.id,
    date: "2025-12-30",
    sets: [{ id: set.id, weightGrams: 0, reps: 6 }],
  };
  const remote = { ...workout, previousResults: [hint] };
  const local = change(clean(workout), { notes: "Темп" });
  const restored = restoreDrafts([{ ...local, conflict: false }], remote);
  expect(restored.draft).toEqual({ ...remote, notes: "Темп" });
  const other = { ...workout, version: 2, name: "Утро" };
  const conflict = settle(restored, nextSave(restored), { conflict: other });
  expect(conflict.status).toBe("conflict");
  expect(conflict.draft.previousResults).toBeUndefined();
  expect(change(clean(remote), {}).status).toBe("idle");
});
