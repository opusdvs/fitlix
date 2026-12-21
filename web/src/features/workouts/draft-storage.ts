import { isActiveWorkout, isWorkoutDraft } from "./api";
import { unsaved, type DraftSnapshot, type Editor } from "./editor";

function prefix(userId: string) {
  return "fitlix.workout." + userId + ".";
}

function keys(start: string) {
  const result: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key?.startsWith(start)) result.push(key);
  }
  return result;
}

function isSnapshot(entry: DraftSnapshot, id: string) {
  const { confirmed, draft, sent, conflict } = entry;
  return (
    isActiveWorkout(confirmed) &&
    confirmed.id === id &&
    isWorkoutDraft(draft) &&
    draft.id === id &&
    draft.version === confirmed.version &&
    draft.startedAt === confirmed.startedAt &&
    typeof conflict === "boolean" &&
    (entry.forbidden === undefined || typeof entry.forbidden === "boolean") &&
    (sent === undefined ||
      ((sent.section === "details" || sent.section === "exercises") &&
        isActiveWorkout(sent.workout) &&
        sent.workout.id === id &&
        sent.workout.version === confirmed.version))
  );
}

type RecordData = {
  schema: 1;
  userId: string;
  workoutId: string;
  updatedAt: number;
  entries: DraftSnapshot[];
};

function decode(raw: string, userId: string, workoutId: string) {
  try {
    const record: RecordData = JSON.parse(raw);
    if (
      record.schema === 1 &&
      record.userId === userId &&
      record.workoutId === workoutId &&
      Number.isFinite(record.updatedAt) &&
      Array.isArray(record.entries) &&
      record.entries.length &&
      record.entries.every((entry) => isSnapshot(entry, workoutId))
    )
      return record;
  } catch {
    // Invalid local data must never reach the save queue.
  }
}

// Read pending changes without taking ownership of another tab’s edits.
export function hasDrafts(userId: string, onlyWorkoutId?: string) {
  const start = prefix(userId);
  try {
    return keys(start).some((key) => {
      const [workoutId, instance] = key.slice(start.length).split(".");
      return (
        (!onlyWorkoutId || onlyWorkoutId === workoutId) &&
        !!instance &&
        !!decode(localStorage.getItem(key) ?? "", userId, workoutId)
      );
    });
  } catch {
    // The editor can still have changes in memory if storage is blocked.
    return false;
  }
}

function snapshots(editor: Editor): DraftSnapshot[] {
  const { confirmed, draft } = editor;
  if (editor.status === "conflict")
    return [draft, ...(editor.alternatives ?? [])].map((draft) => ({
      confirmed,
      draft,
      conflict: true,
    }));
  if (editor.status === "forbidden")
    return [{ confirmed, draft, conflict: false, forbidden: true }];
  return [{ confirmed, draft, sent: "sent" in editor ? editor.sent : undefined, conflict: false }];
}

// Keep each claimed key locked until this editor unmounts. Closing the tab
// releases its browser locks even when no pagehide event is delivered.
function claim(key: string, signal: AbortSignal) {
  return new Promise<boolean>((resolve, reject) => {
    navigator.locks
      .request(key, { ifAvailable: true }, (lock) => {
        if (!lock || signal.aborted) return resolve(false);
        resolve(true);
        return new Promise<void>((release) => {
          signal.addEventListener("abort", () => release(), { once: true });
        });
      })
      .catch(reject);
  });
}

export function draftGenerationKey(userId: string, workoutId: string) {
  return prefix(userId) + "generation." + workoutId;
}

export async function openDrafts(userId: string, workoutId: string, signal: AbortSignal) {
  const start = prefix(userId) + workoutId + ".";
  // Acquire abandoned keys as a group so two simultaneous opens cannot split them.
  return navigator.locks.request(start, async () => {
    // Completing or cancelling invalidates writers before other tabs receive the storage event.
    const generation = draftGenerationKey(userId, workoutId);
    let token = localStorage.getItem(generation);
    if (!token) {
      token = crypto.randomUUID();
      localStorage.setItem(generation, token);
    }
    const records: { key: string; record: RecordData }[] = [];
    for (const key of keys(start)) {
      if (!(await claim(key, signal))) continue;
      const record = decode(localStorage.getItem(key) ?? "", userId, workoutId);
      if (record) records.push({ key, record });
    }
    records.sort((a, b) => b.record.updatedAt - a.record.updatedAt);
    const primary = records[0]?.key ?? start + crypto.randomUUID();
    if (!records.length) await claim(primary, signal);
    function otherDraft(key: string) {
      return (
        key.startsWith(start) &&
        key !== primary &&
        !records.some((record) => record.key === key) &&
        !!decode(localStorage.getItem(key) ?? "", userId, workoutId)
      );
    }
    return {
      entries: records.flatMap(({ record }) => record.entries),
      // Cancellation also discards drafts whose tab closed after this editor opened.
      hasOtherDraft() {
        try {
          return keys(start).some(otherDraft);
        } catch {
          return false;
        }
      },
      async hasDraftInAnotherTab() {
        try {
          const { held } = await navigator.locks.query();
          return !!held?.some(({ name }) => name && otherDraft(name));
        } catch {
          return false;
        }
      },
      save(editor: Editor) {
        try {
          if (
            signal.aborted ||
            editor.confirmed.id !== workoutId ||
            localStorage.getItem(generation) !== token
          )
            return false;
          if (!unsaved(editor)) localStorage.removeItem(primary);
          else {
            const record: RecordData = {
              schema: 1,
              userId,
              workoutId,
              updatedAt: Date.now(),
              entries: snapshots(editor),
            };
            localStorage.setItem(primary, JSON.stringify(record));
            if (localStorage.getItem(generation) !== token) {
              localStorage.removeItem(primary);
              return false;
            }
          }
          for (const { key } of records.slice(1)) localStorage.removeItem(key);
          return true;
        } catch {
          return false;
        }
      },
    };
  });
}

export function clearWorkoutDrafts(userId: string, workoutId: string) {
  try {
    localStorage.removeItem(draftGenerationKey(userId, workoutId));
    for (const key of keys(prefix(userId) + workoutId + ".")) localStorage.removeItem(key);
  } catch {
    // The workout is no longer active even if the browser blocks storage.
  }
}

export function clearDrafts(userId: string) {
  try {
    for (const key of keys(prefix(userId) + "generation")) localStorage.removeItem(key);
    for (const key of keys(prefix(userId))) localStorage.removeItem(key);
  } catch {
    // A browser blocking storage must not block logout.
  }
}
