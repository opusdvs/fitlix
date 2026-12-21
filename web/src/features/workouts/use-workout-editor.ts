"use client";

import { useCallback, useEffect, useEffectEvent, useState } from "react";
import { useSession } from "../auth/session-sync";
import {
  cancelWorkout,
  completeWorkout,
  readWorkout,
  saveWorkout,
  type ActiveWorkout,
  type SaveResult,
  type UpdateError,
} from "./api";
import { clearWorkoutDrafts, draftGenerationKey, hasDrafts } from "./draft-storage";
import { useWorkoutDrafts } from "./use-workout-drafts";
import {
  unsaved,
  change,
  changed,
  clean,
  scheduledSave,
  settle,
  catalogChange as reflectCatalogChange,
  type Editor,
  type ListUpdate,
  type Save,
} from "./editor";

function reconcile(current: Editor | null, workout: ActiveWorkout) {
  if (current?.confirmed.id === workout.id) {
    if (
      unsaved(current) ||
      current.confirmed === workout ||
      current.confirmed.version > workout.version
    )
      return current;
    // History edits can refresh hints at the same version. Keep the receipt
    // for a draft that finished saving while the catalog was open.
    if (current.status === "saved" && current.confirmed.version === workout.version)
      return clean(workout, "saved");
  }
  return clean(workout);
}

export function useWorkoutEditor(
  userId: string,
  csrfToken: string,
  onRetire: (id: string) => void,
) {
  const [editor, setEditor] = useState<Editor | null>(null);
  const { endSession, checkSession, sessionSignal } = useSession();
  const dirty = unsaved(editor);
  const {
    recovery,
    restored,
    dismissRecovery,
    storageError,
    prepareReturn,
    draftInAnotherTab,
    hasOtherDraft,
  } = useWorkoutDrafts(userId, editor, setEditor);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  // A prefetched page can still contain a workout after completion or cancellation.
  const [retiredIds, setRetiredIds] = useState<ReadonlySet<string>>(() => new Set());
  const retire = useCallback(
    (id: string) => {
      setRetiredIds((ids) => new Set(ids).add(id));
      setEditor((current) => (current?.confirmed.id === id ? null : current));
      onRetire(id);
    },
    [onRetire],
  );
  const enter = useCallback(
    (workout: ActiveWorkout) => {
      if (!retiredIds.has(workout.id)) setEditor((current) => reconcile(current, workout));
    },
    [retiredIds],
  );

  useEffect(() => {
    function retired(event: StorageEvent) {
      const prefix = draftGenerationKey(userId, "");
      if (event.newValue === null && event.key?.startsWith(prefix)) {
        retire(event.key.slice(prefix.length));
      }
    }
    window.addEventListener("storage", retired);
    return () => window.removeEventListener("storage", retired);
  }, [retire, userId]);

  useEffect(() => {
    if (!dirty) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    // A session change must still be able to remove the previous account's page.
    window.addEventListener("beforeunload", warn, { signal: sessionSignal });
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, sessionSignal]);

  useEffect(() => {
    if (recovery !== "ready" || !editor) return;
    const queued = scheduledSave(editor, cancellingId === editor.confirmed.id, Date.now());
    if (!queued) return;
    const { sent, delay } = queued;
    const timer = window.setTimeout(() => {
      setEditor((current) =>
        current === editor ? { ...editor, status: "saving", sent } : current,
      );
    }, delay);
    return () => window.clearTimeout(timer);
  }, [editor, recovery, cancellingId]);

  const finish = useEffectEvent((sent: Save, result: SaveResult) => {
    if (result === "unauthorized") return endSession();
    if (result === "forbidden") checkSession();
    setEditor((current) =>
      current && "sent" in current && current.sent === sent
        ? settle(current, sent, result)
        : current,
    );
  });

  // Keep the request snapshot stable while the user continues editing the draft.
  const checking = editor?.status === "checking";
  const pending = editor?.status === "saving" || checking ? editor.sent : null;
  useEffect(() => {
    if (!pending) return;
    let cancelled = false;
    const request = checking
      ? readWorkout(pending.workout.id)
      : saveWorkout(pending.section, pending.workout, csrfToken);
    void request.then((result) => {
      if (!cancelled) finish(pending, result);
    });
    return () => {
      cancelled = true;
    };
  }, [pending, checking, csrfToken]);

  function open(workout: ActiveWorkout, recovered: Editor | null) {
    setEditor((current) => {
      if (recovered && !unsaved(current)) return recovered;
      return reconcile(current, workout);
    });
  }

  function edit(workout: ActiveWorkout, field: "name" | "date" | "notes", value: string) {
    dismissRecovery();
    const due = Date.now() + 700;
    setEditor((current) => change(reconcile(current, workout), { [field]: value }, due));
  }

  function editList(workout: ActiveWorkout, update: ListUpdate, typing = false) {
    dismissRecovery();
    const due = typing ? Date.now() + 700 : 0;
    setEditor((current) => {
      const previous = reconcile(current, workout);
      return change(previous, { exercises: update(previous.draft.exercises) }, due);
    });
  }

  function catalogChange(update: ListUpdate) {
    setEditor((current) => current && reflectCatalogChange(current, update));
  }

  function flush() {
    setEditor((current) =>
      current && (current.due || current.listDue) ? { ...current, due: 0, listDue: 0 } : current,
    );
  }

  function retry() {
    setEditor((current) =>
      current?.status === "unavailable" || current?.status === "forbidden"
        ? { ...current, status: "checking", due: 0, listDue: 0 }
        : current,
    );
  }

  function chooseAlternative(index: number) {
    setEditor((current) => {
      if (current?.status !== "conflict" || !current.alternatives?.[index]) return current;
      const alternatives = [...current.alternatives];
      const draft = alternatives[index];
      alternatives[index] = current.draft;
      return { ...current, draft, alternatives };
    });
  }

  function resolve(keepDraft: boolean) {
    dismissRecovery();
    setEditor((current) =>
      current?.status === "conflict"
        ? keepDraft
          ? changed({ ...current, due: 0, listDue: 0 })
          : clean(current.confirmed, "saved")
        : current,
    );
  }

  async function complete(workout: ActiveWorkout) {
    if (recovery !== "ready" || dirty || editor?.confirmed !== workout) return "invalid";
    // A clean editor has already cleared its own draft in the layout effect.
    if (hasDrafts(userId, workout.id)) return "other-draft";
    return applyFinalResult(workout, await completeWorkout(workout, csrfToken));
  }

  async function cancel(warned: boolean) {
    if (
      !editor ||
      editor.confirmed.id !== cancellingId ||
      recovery !== "ready" ||
      pending ||
      editor.status === "conflict" ||
      editor.status === "missing"
    )
      return "invalid";
    if (!warned && hasOtherDraft()) return "other-draft";
    const { confirmed } = editor;
    return applyFinalResult(confirmed, await cancelWorkout(confirmed, csrfToken));
  }

  function applyFinalResult<T extends { id: string }>(
    workout: ActiveWorkout,
    result: T | UpdateError,
  ) {
    if (sessionSignal.aborted) return "unauthorized";
    if (typeof result === "string") {
      if (result === "unauthorized") endSession();
      if (result === "forbidden") checkSession();
      if (result === "missing") {
        setEditor((current) =>
          current?.confirmed === workout ? { ...current, status: "missing" } : current,
        );
      }
      return result;
    }
    if ("conflict" in result) {
      // The final PUT carries no edits. Keep the entire version the athlete reviewed for comparison.
      setEditor((current) =>
        current?.confirmed === workout
          ? {
              ...current,
              status: "conflict",
              confirmed: result.conflict,
              draft: {
                ...current.draft,
                version: result.conflict.version,
                previousResults: result.conflict.previousResults,
              },
            }
          : current,
      );
      return "conflict";
    }
    clearWorkoutDrafts(userId, result.id);
    retire(result.id);
    return result;
  }

  function active(initial: ActiveWorkout | null) {
    // The page can have been prefetched before start, or refreshed on another device.
    if (!editor) return initial && retiredIds.has(initial.id) ? null : initial;
    if (
      initial &&
      !dirty &&
      initial.id === editor.confirmed.id &&
      initial.version > editor.confirmed.version
    )
      return initial;
    return editor.draft;
  }

  return {
    active,
    retiredIds,
    complete,
    cancel,
    setCancellingId,
    hasOtherDraft,
    dirty,
    enter,
    prepareReturn,
    draftInAnotherTab,
    recovery,
    restored: restored && editor?.status !== "conflict" && editor?.status !== "missing",
    dismissRecovery,
    storageError: dirty && storageError,
    open,
    edit,
    editList,
    catalogChange,
    flush,
    retry,
    resolve,
    chooseAlternative,
    alternatives: editor?.status === "conflict" ? editor.alternatives : undefined,
    status: editor?.status,
    confirmed: editor?.confirmed,
  };
}
