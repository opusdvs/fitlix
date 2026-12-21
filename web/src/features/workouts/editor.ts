import type { ActiveWorkout, SaveResult, Section, WorkoutExercise } from "./api";
import { validCardio } from "./cardio";
import { fieldErrors, sameDetails, workoutToday } from "./details";
import { validSets, type SetDraft } from "./sets";

export type ListUpdate = (items: WorkoutExercise[]) => WorkoutExercise[];
export type Save = { section: Section; workout: ActiveWorkout };

export type Editor = {
  confirmed: ActiveWorkout;
  draft: ActiveWorkout;
  due: number;
  listDue: number;
} & (
  | { status: "idle" | "changed" | "saved" | "invalid" | "invalid-list" | "missing" }
  | { status: "conflict"; alternatives?: ActiveWorkout[] }
  | {
      status: "saving" | "checking" | "unavailable" | "forbidden";
      sent: Save;
      catalogChanges?: ListUpdate[];
    }
);

export function unsaved(editor: Editor | null) {
  return editor !== null && editor.status !== "idle" && editor.status !== "saved";
}

export function clean(workout: ActiveWorkout, status: "idle" | "saved" = "idle"): Editor {
  return { confirmed: workout, draft: workout, status, due: 0, listDue: 0 };
}

function sameSets(a: SetDraft[], b: SetDraft[]) {
  return (
    a.length === b.length &&
    a.every(
      ({ id, weightGrams, reps, completed }, i) =>
        id === b[i].id &&
        weightGrams === b[i].weightGrams &&
        reps === b[i].reps &&
        completed === b[i].completed,
    )
  );
}

function sameResults(a: WorkoutExercise, b: WorkoutExercise) {
  return (
    sameSets(a.sets, b.sets) &&
    a.cardio?.durationMinutes === b.cardio?.durationMinutes &&
    a.cardio?.distanceMeters === b.cardio?.distanceMeters &&
    a.cardio?.completed === b.cardio?.completed
  );
}

function sameList(a: WorkoutExercise[], b: WorkoutExercise[]) {
  return (
    a.length === b.length &&
    a.every(
      (block, i) =>
        block.id === b[i].id && block.exercise.id === b[i].exercise.id && sameResults(block, b[i]),
    )
  );
}

function sameWorkout(a: ActiveWorkout, b: ActiveWorkout) {
  return sameDetails(a, b) && sameList(a.exercises, b.exercises);
}

export function changed({ confirmed, draft, due, listDue }: Editor): Editor {
  return sameWorkout(draft, confirmed)
    ? clean(confirmed)
    : { confirmed, draft, due, listDue, status: "changed" };
}

type Edits = Partial<Pick<ActiveWorkout, "name" | "notes" | "date" | "exercises">>;

export function change(editor: Editor, edits: Edits, due = 0): Editor {
  const deadlines = edits.exercises ? { listDue: due } : { due };
  const next = { ...editor, draft: { ...editor.draft, ...edits }, ...deadlines };
  if ("sent" in editor || editor.status === "conflict" || editor.status === "missing") return next;
  return changed(next);
}

// A catalog write is already durable. Apply it to both snapshots and to any
// response that was already in flight, without changing the request identity.
export function catalogChange(editor: Editor, update: ListUpdate): Editor {
  const apply = (workout: ActiveWorkout) => ({ ...workout, exercises: update(workout.exercises) });
  const current = { ...editor, confirmed: apply(editor.confirmed), draft: apply(editor.draft) };
  if (current.status === "conflict" && current.alternatives)
    return { ...current, alternatives: current.alternatives.map(apply) };
  if (current.status === "saving" || current.status === "checking") {
    return { ...current, catalogChanges: [...(current.catalogChanges ?? []), update] };
  }
  if (current.status === "changed" || current.status === "invalid-list") return changed(current);
  return current;
}

// A confirmed cancellation waits for any request in flight but must not start another save.
export function scheduledSave(editor: Editor, cancelling: boolean, now: number) {
  if (cancelling || editor.status !== "changed") return null;
  const { draft, due, listDue } = editor;
  const sent = nextSave(editor);
  if (
    sent.section === "details" &&
    (sameDetails(draft, editor.confirmed) ||
      Object.keys(fieldErrors(draft, workoutToday(draft.startedAt, now))).length)
  )
    return null;
  return { sent, delay: Math.max(0, (sent.section === "exercises" ? listDue : due) - now) };
}

// sent.workout represents exactly what the server should contain after this PUT.
// Text can still be debouncing or invalid while the user changes the list.
export function nextSave({ confirmed, draft }: Editor): Save {
  // A half-typed number must not erase the saved value or prevent other edits.
  const exercises = draft.exercises.map((block) => {
    if (block.cardio ? validCardio(block.cardio) : validSets(block.sets)) return block;
    const previous = confirmed.exercises.find((item) => item.id === block.id);
    if (block.cardio) {
      const { durationMinutes, distanceMeters, completed } = block.cardio;
      const time =
        typeof durationMinutes === "string"
          ? (previous?.cardio?.durationMinutes ?? null)
          : durationMinutes;
      return {
        ...block,
        cardio: {
          durationMinutes: time,
          distanceMeters:
            typeof distanceMeters === "string"
              ? (previous?.cardio?.distanceMeters ?? null)
              : distanceMeters,
          completed: completed && time !== null,
        },
      };
    }
    const sets = block.sets.map(({ id, weightGrams, reps, completed }) => {
      const old = previous?.sets.find((set) => set.id === id);
      const count = typeof reps === "string" ? (old?.reps ?? null) : reps;
      return {
        id,
        weightGrams: typeof weightGrams === "string" ? (old?.weightGrams ?? null) : weightGrams,
        reps: count,
        completed: completed && count !== null,
      };
    });
    return { ...block, sets };
  });
  if (!sameList(confirmed.exercises, exercises)) {
    return { section: "exercises", workout: { ...confirmed, exercises } };
  }
  return { section: "details", workout: { ...draft, exercises: confirmed.exercises } };
}

// Keep remote results for untouched blocks, even when the local order changed.
// If a remotely removed block has local edits, keep it visible for comparison.
function mergeList(
  base: WorkoutExercise[],
  draft: WorkoutExercise[],
  remote: WorkoutExercise[],
  sent: WorkoutExercise[],
) {
  const originals = new Map(base.map((block) => [block.id, block]));
  const attempted = new Map(sent.map((block) => [block.id, block]));
  const saved = new Map(remote.map((block) => [block.id, block]));
  const edited = new Map(
    draft
      .filter((block) => {
        const original = originals.get(block.id);
        const submitted = attempted.get(block.id);
        return (
          !original || !sameResults(original, block) || !submitted || !sameResults(submitted, block)
        );
      })
      .map((block) => [block.id, block]),
  );
  const useRemoteOrder =
    draft.length === base.length &&
    draft.length === sent.length &&
    draft.every(
      (block, i) =>
        block.id === base[i].id &&
        block.id === sent[i].id &&
        (saved.has(block.id) || !edited.has(block.id)),
    );
  return (useRemoteOrder ? remote : draft).map(
    (block) => edited.get(block.id) ?? saved.get(block.id) ?? block,
  );
}

// Only a matching block UUID identifies our own lost POST. A competing start
// with unrelated IDs still goes through the normal "append selection" prompt.
export function recoverStart(
  workout: ActiveWorkout,
  attempted: WorkoutExercise[],
  selection: WorkoutExercise[],
): Editor | null {
  const ids = new Set(attempted.map((block) => block.id));
  if (!workout.exercises.some((block) => ids.has(block.id))) return null;
  const original = { ...workout, exercises: attempted };
  const local = change(clean(original), { exercises: selection });
  return settle(local, { section: "exercises", workout: original }, { conflict: workout });
}

export function settle(
  editor: Editor,
  sent: Save,
  result: Exclude<SaveResult, "unauthorized">,
): Editor {
  const { draft, due, listDue, confirmed: base } = editor;
  if (typeof result === "string") {
    const current = { confirmed: base, draft, due, listDue };
    if (result === "invalid") {
      if (!sameWorkout(nextSave(editor).workout, sent.workout)) return changed(editor);
      return { ...current, status: sent.section === "exercises" ? "invalid-list" : "invalid" };
    }
    if (result === "missing") return { ...current, status: result };
    return { ...current, status: result, sent };
  }
  let confirmed = "conflict" in result ? result.conflict : result;
  if ("sent" in editor && editor.catalogChanges) {
    for (const update of editor.catalogChanges) {
      confirmed = { ...confirmed, exercises: update(confirmed.exercises) };
    }
  }
  return reconcileSnapshot(
    editor,
    confirmed,
    sent.workout,
    "conflict" in result || editor.status === "checking",
  );
}

function reconcileSnapshot(
  { confirmed: base, draft, due, listDue }: Editor,
  confirmed: ActiveWorkout,
  sent?: ActiveWorkout,
  checking = true,
): Editor {
  if (sameWorkout(draft, confirmed)) return clean(confirmed, "saved");
  const unchanged = confirmed.version === base.version && sameWorkout(confirmed, base);
  const accepted = sent && confirmed.version === base.version + 1 && sameWorkout(confirmed, sent);
  const conflict = checking && !unchanged && !accepted;
  // Undoing a pending change is itself a local edit. Preserve it for comparison
  // even when a competing save only touched the other section.
  const attempted = sent ?? base;
  const local =
    conflict && sameDetails(draft, base) && sameDetails(draft, attempted) ? confirmed : draft;
  const exercises = conflict
    ? mergeList(base.exercises, draft.exercises, confirmed.exercises, attempted.exercises)
    : draft.exercises;
  const next = {
    confirmed,
    draft: {
      ...local,
      exercises,
      version: confirmed.version,
      sourceWorkout: confirmed.sourceWorkout,
      sourcePlan: confirmed.sourcePlan,
      planGoals: confirmed.planGoals,
      previousResults: confirmed.previousResults,
    },
    due,
    listDue,
  };
  if (sameWorkout(next.draft, confirmed)) return clean(confirmed, "saved");
  return { ...next, status: conflict ? "conflict" : "changed" };
}

export type DraftSnapshot = {
  confirmed: ActiveWorkout;
  draft: ActiveWorkout;
  sent?: Save;
  conflict: boolean;
  forbidden?: boolean;
};

// Each tab may have closed before sending anything, or after a PUT committed
// but before its response arrived. Only a snapshot actually sent can confirm it.
export function restoreDrafts(entries: DraftSnapshot[], remote: ActiveWorkout): Editor {
  const versions: ActiveWorkout[] = [];
  let conflict = false;
  let forbidden = false;
  const catalog = new Map(remote.exercises.map(({ exercise }) => [exercise.id, exercise]));
  for (const entry of entries) {
    const { confirmed, draft, sent } = entry;
    const editor = { ...clean(confirmed), draft };
    const result = reconcileSnapshot(editor, remote, sent?.workout);
    if (result.status === "saved") continue;
    forbidden ||= !!entry.forbidden;
    conflict ||= entry.conflict || result.status === "conflict";
    if (versions.some((other) => sameWorkout(other, result.draft))) continue;
    // A rename doesn't bump the workout version. Keep any incompatible local
    // results visible for comparison if the exercise type changed.
    const exercises = result.draft.exercises.map((block) => {
      const exercise = catalog.get(block.exercise.id);
      return exercise && exercise.type === block.exercise.type ? { ...block, exercise } : block;
    });
    versions.push({ ...result.draft, exercises });
  }
  const [draft, ...alternatives] = versions;
  if (!draft) return clean(remote, "saved");
  const current = { ...clean(remote), draft };
  if (conflict || alternatives.length) return { ...current, status: "conflict", alternatives };
  if (forbidden) return { ...current, status: "forbidden", sent: nextSave(current) };
  return changed(current);
}
