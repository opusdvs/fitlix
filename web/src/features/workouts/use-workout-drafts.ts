"use client";

import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { useSession } from "../auth/session-sync";
import { readWorkout } from "./api";
import { hasDrafts, openDrafts } from "./draft-storage";
import { restoreDrafts, unsaved, type Editor } from "./editor";

type Store = Awaited<ReturnType<typeof openDrafts>>;
type Recovery =
  | { id: string; status: "ready"; store: Store | null; restored: boolean }
  | { id: string; status: "comparing" | "missing" | "unavailable" };

export function useWorkoutDrafts(
  userId: string,
  editor: Editor | null,
  setEditor: Dispatch<SetStateAction<Editor | null>>,
) {
  const { sessionSignal, endSession, checkSession } = useSession();
  const id = editor?.confirmed.id;
  const [recovery, setRecovery] = useState<Recovery | null>(null);
  const [writeFailed, setWriteFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const [otherTab, setOtherTab] = useState<"checking" | "visible" | null>(null);

  const handleSession = useEffectEvent((reason: "unauthorized" | "forbidden") => {
    if (reason === "unauthorized") endSession();
    else checkSession();
  });

  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, sessionSignal]);
    async function recover(workoutId: string) {
      const store = await openDrafts(userId, workoutId, signal).catch(() => null);
      if (signal.aborted) return;
      let restored = false;
      if (store?.entries.length) {
        setRecovery({ id: workoutId, status: "comparing" });
        const remote = await readWorkout(workoutId);
        if (signal.aborted) return;
        if (typeof remote === "string") {
          if (remote === "unauthorized" || remote === "forbidden") handleSession(remote);
          setRecovery({ id: workoutId, status: remote === "missing" ? "missing" : "unavailable" });
          return;
        }
        const result = restoreDrafts(store.entries, remote);
        // A previously rejected save still needs a manual retry, even after a successful check.
        restored = result.status !== "conflict";
        setEditor(result);
      }
      setRecovery({ id: workoutId, status: "ready", store, restored });
    }
    void recover(id);
    return () => controller.abort();
  }, [id, sessionSignal, userId, setEditor, revision]);

  const current = recovery?.id === id ? recovery : null;
  const store = current?.status === "ready" ? current.store : null;

  function prepareReturn() {
    setOtherTab("checking");
    // A tab may have closed since this editor first checked for drafts.
    // Never replace edits still owned by this tab, including memory-only edits.
    if (id && !unsaved(editor)) {
      setRecovery(null);
      setRevision((value) => value + 1);
    }
  }

  const checkOtherTab = otherTab !== null;
  useEffect(() => {
    if (!checkOtherTab || !store) return;
    let active = true;
    const check = async () => {
      const found = await store.hasDraftInAnotherTab();
      if (active) setOtherTab(found ? "visible" : null);
    };
    void check();
    window.addEventListener("storage", check);
    return () => {
      active = false;
      window.removeEventListener("storage", check);
    };
  }, [checkOtherTab, store]);

  function dismissRecovery() {
    setOtherTab(null);
    if (current?.status === "ready" && current.restored) {
      setRecovery({ ...current, restored: false });
    }
  }

  // Commit to the device before the save effect starts its PUT, even while
  // typing, before debounce expires, or while another section is in flight.
  useLayoutEffect(() => {
    if (!editor || !store || sessionSignal.aborted) return;
    const failed = !store.save(editor);
    if (failed !== writeFailed) queueMicrotask(() => setWriteFailed(failed));
  }, [editor, store, sessionSignal, writeFailed]);

  return {
    recovery: id ? (current?.status ?? "checking") : "ready",
    restored: current?.status === "ready" && current.restored,
    prepareReturn,
    draftInAnotherTab: otherTab === "visible",
    hasOtherDraft: () => store?.hasOtherDraft() ?? (!!id && hasDrafts(userId, id)),
    dismissRecovery,
    storageError: current?.status === "ready" && (!store || writeFailed),
  };
}
