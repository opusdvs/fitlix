"use client";

import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { EmptyState, ErrorState, SkeletonCard } from "../../shared/ui";
import { useSession } from "../auth/session-sync";
import { setExerciseNote, type Exercise } from "../exercises/api";
import { startWorkout, type ActiveWorkout, type WorkoutExercise } from "./api";
import { blockActions, newExerciseBlock } from "./blocks";
import { describeCardioGoal, emptyCardio } from "./cardio";
import { clearDrafts, hasDrafts } from "./draft-storage";
import { recoverStart, type ListUpdate } from "./editor";
import { vibrate } from "./haptics";
import { type OverviewActive, workoutPreview } from "./overview";
import { validDate } from "./validation";
import { nextAction } from "./actions";
import { startFromRecord, type RecordStart, type StartConflict } from "./start-from-record";
import { useRestTimer } from "./rest-timer";
import { canComplete, newSet, setCompleted, setLabels, setParts } from "./sets";
import { useWorkoutEditor } from "./use-workout-editor";

// A start conflict confirms an active workout without disclosing its ID.
type Activity = ActiveWorkout | OverviewActive | "conflict" | null;

type Workout = {
  rest: ReturnType<typeof useRestTimer>;
  editor: ReturnType<typeof useWorkoutEditor>;
  canResume: boolean | undefined;
  resumable: ActiveWorkout | OverviewActive | null;
  reportActivity: (result: Exclude<Activity, "conflict"> | "unavailable") => void;
  status: "idle" | "invalid" | "starting" | "forbidden" | "unavailable" | "missing" | StartConflict;
  start: (target?: string | RecordStart) => Promise<"started" | Workout["status"]>;
  startTarget?: string | RecordStart;
  clearStartError: () => void;
  completionHref: string | null;
  showCompletion: (href: string) => void;
  hasPendingDraft: () => boolean;
  returnToWorkout: () => void;
  discardDrafts: () => void;
  selection: WorkoutExercise[];
  folded: ReadonlySet<string>;
  toggleExercise: (id: string) => void;
  addedBlockRef: RefObject<string[] | null>;
  setSelection: (update: ListUpdate) => void;
  update: (item: Exercise) => void;
  saveNote: (id: string, note: string | null) => Promise<boolean>;
  removeFromSelection: (id: string) => void;
};

const WorkoutContext = createContext<Workout | null>(null);

// Mounted inside the session boundary so switching accounts clears the selection.
export function WorkoutProvider({
  children,
  userId,
  csrfToken,
  workoutHref,
}: {
  children: ReactNode;
  userId: string;
  csrfToken: string;
  workoutHref: string;
}) {
  const { endSession, checkSession, sessionSignal } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const [activity, setActivity] = useState<Activity>();
  const [folded, setFolded] = useState<Set<string>>(() => new Set());
  const reportActivity = useCallback<Workout["reportActivity"]>((result) => {
    if (result === "unavailable") setActivity((previous) => previous ?? null);
    else setActivity(result);
  }, []);
  const onRetire = useCallback((id: string) => {
    setFolded(new Set());
    setActivity((current) => (current === "conflict" || current?.id === id ? null : current));
  }, []);
  const rest = useRestTimer(userId);
  const editor = useWorkoutEditor(userId, csrfToken, onRetire);
  const [previousPath, setPreviousPath] = useState(pathname);
  const [completionHref, setCompletionHref] = useState<string | null>(null);
  const [attempt, setAttempt] = useState<{
    pathname: string;
    status: Workout["status"];
    target?: string | RecordStart;
  } | null>(null);
  const [selection, setSelection] = useState<WorkoutExercise[]>([]);
  const addedBlockRef = useRef<string[] | null>(null);
  const unconfirmed = useRef<WorkoutExercise[]>([]);
  const status = attempt?.status ?? "idle";

  // Recovery can finish in the picker before the first visit to the recording screen.
  if (previousPath !== pathname) {
    setPreviousPath(pathname);
    if (previousPath === workoutHref) editor.dismissRecovery();
    else setCompletionHref(null);
  }

  // Keep the pending lock across navigation, but leave the error on its original page.
  if (attempt && status !== "starting" && attempt.pathname !== pathname) {
    setAttempt(null);
  }

  const start: Workout["start"] = async (target) => {
    if (status === "starting") return status;
    setAttempt({ pathname, status: "starting", target });
    const fromRecord = typeof target === "object";
    const result = fromRecord
      ? await startFromRecord(target, csrfToken, sessionSignal)
      : await startWorkout(csrfToken, selection, target);
    if (sessionSignal.aborted) return "idle";
    if (result === "unauthorized") {
      endSession();
      return "idle";
    }
    if (typeof result === "string") {
      if (result === "workout_active") setActivity("conflict");
      if (!fromRecord && result === "unavailable" && !unconfirmed.current.length)
        unconfirmed.current = selection;
      setAttempt({ pathname, status: result, target });
      if (result === "forbidden") checkSession();
      return result;
    }
    const recovered = fromRecord ? null : recoverStart(result, unconfirmed.current, selection);
    unconfirmed.current = [];
    reportActivity(result);
    editor.open(result, recovered);
    if (!fromRecord) {
      const saved = new Set(result.exercises.map((block) => block.id));
      setSelection((current) => (recovered ? [] : current.filter((block) => !saved.has(block.id))));
    }
    setAttempt(null);
    return "started";
  };

  function toggleExercise(id: string) {
    setFolded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function updateSelection(update: ListUpdate) {
    setSelection(update);
    unconfirmed.current = update(unconfirmed.current);
  }

  function update(item: Exercise) {
    const apply: ListUpdate = (items) =>
      items.map((block) =>
        block.exercise.id === item.id
          ? {
              ...block,
              exercise: item,
              sets: item.type === "cardio" ? [] : block.sets,
              cardio: item.type === "cardio" ? (block.cardio ?? emptyCardio) : undefined,
            }
          : block,
      );
    updateSelection(apply);
    editor.catalogChange(apply);
  }

  async function saveNote(id: string, note: string | null) {
    const error = await setExerciseNote(id, note, csrfToken, sessionSignal);
    if (sessionSignal.aborted) return false;
    if (error === "unauthorized") endSession();
    if (error === "forbidden") checkSession();
    if (error) return false;
    const apply: ListUpdate = (items) =>
      items.map((block) => {
        if (block.exercise.id !== id) return block;
        const exercise = { ...block.exercise };
        if (note === null) delete exercise.note;
        else exercise.note = note;
        return { ...block, exercise };
      });
    updateSelection(apply);
    editor.catalogChange(apply);
    return true;
  }

  function removeFromSelection(id: string) {
    updateSelection((items) => items.filter((block) => block.exercise.id !== id));
  }

  const available = canResume(activity, editor);
  return (
    <WorkoutContext
      value={{
        editor,
        rest,
        canResume: available,
        resumable: available && activity && activity !== "conflict" ? activity : null,
        reportActivity,
        status,
        start,
        startTarget: attempt?.target,
        clearStartError: () =>
          setAttempt((current) => (current?.status === "starting" ? current : null)),
        completionHref,
        showCompletion: (href) => {
          setCompletionHref(href);
          router.replace(href);
        },
        hasPendingDraft: () => editor.dirty || hasDrafts(userId),
        returnToWorkout: () => {
          editor.prepareReturn();
          router.push(workoutHref);
        },
        discardDrafts: () => clearDrafts(userId),
        selection,
        folded,
        toggleExercise,
        setSelection,
        addedBlockRef,
        update,
        saveNote,
        removeFromSelection,
      }}
    >
      {children}
    </WorkoutContext>
  );
}

function canResume(activity: Activity | undefined, editor: Workout["editor"]) {
  if (activity === undefined) return undefined;
  if (activity === "conflict") return true;
  // An overview or prefetched page can arrive after the workout was closed.
  if (!activity || editor.retiredIds.has(activity.id)) return false;
  const missing = editor.status === "missing" || editor.recovery === "missing";
  return !missing || editor.confirmed?.id !== activity.id;
}

export function useWorkout() {
  const workout = useContext(WorkoutContext);
  if (!workout) throw new Error("Missing workout provider");
  return workout;
}

// Keep the calendar usable while the session and its editor are loading.
export function useCalendarWorkout() {
  const context = useContext(WorkoutContext);
  if (!context?.resumable) return null;
  const { resumable: activity, editor } = context;
  const draft = editor.active(null);
  const record =
    draft?.id === activity.id && (editor.dirty || draft.version >= activity.version)
      ? draft
      : activity;
  if (!("notes" in record)) return { record };
  const next = nextAction(record.exercises, null);
  const preview = workoutPreview(record);
  if (!validDate(preview.date)) preview.date = activity.date;
  return { record: preview, next };
}

// Only the workout screen and its picker open an editor. The provider keeps
// ownership of the draft during navigation, including a trip to the profile.
export function WorkoutEntry({
  initial,
  children,
}: {
  initial: ActiveWorkout | null;
  children: ReactNode;
}) {
  const {
    editor: { enter, recovery, confirmed, retiredIds },
    reportActivity,
  } = useWorkout();
  const { reload } = useSession();
  const active = confirmed ?? initial;
  useLayoutEffect(() => {
    reportActivity(active);
  }, [active, reportActivity]);
  useLayoutEffect(() => {
    if (initial) enter(initial);
  }, [initial, enter]);
  // The SSR form is visible before hydration. Do not let the user type into
  // controls that will be replaced while we check the device for drafts.
  if (initial && !retiredIds.has(initial.id) && !confirmed)
    return (
      <fieldset disabled inert style={{ display: "contents" }}>
        {children}
      </fieldset>
    );
  if (recovery === "checking" || recovery === "comparing")
    return (
      <div role="status">
        <p>{recovery === "checking" ? "Проверяем черновик…" : "Сверяем изменения с аккаунтом…"}</p>
        <SkeletonCard />
      </div>
    );
  if (recovery === "unavailable")
    return <ErrorState title="Не удалось сверить черновик с аккаунтом" onRetry={reload} />;
  if (recovery === "missing")
    return (
      <EmptyState
        title="Тренировка больше не активна"
        description="Черновик остался на устройстве. Мы не перенесли его в другую тренировку."
      />
    );
  return children;
}

type RemovedResult = {
  workoutId?: string;
  title: string;
  detail: string;
  restore: ListUpdate;
};

function insertOnce<T extends { id: string }>(items: T[], index: number, item: T) {
  if (items.some((current) => current.id === item.id)) return items;
  return items.toSpliced(Math.min(index, items.length), 0, item);
}

export function useWorkoutList(initial: ActiveWorkout | null) {
  const { editor, rest, selection, setSelection, addedBlockRef, status } = useWorkout();
  const active = editor.active(initial);
  const items = active?.exercises ?? selection;
  const [removed, setRemoved] = useState<RemovedResult | null>(null);
  useEffect(() => {
    if (!removed) return;
    const timer = window.setTimeout(() => setRemoved(null), 5000);
    return () => window.clearTimeout(timer);
  }, [removed]);

  function edit(update: ListUpdate, typing = false) {
    if (active) editor.editList(active, update, typing);
    else setSelection(update);
  }

  const actions = blockActions(edit);
  function rememberRemoval(id: string, setId?: string) {
    const index = items.findIndex((item) => item.id === id);
    const block = items[index];
    if (!block) return;
    const { sets, exercise, cardio } = block;
    const workoutId = active?.id;
    if (setId) {
      const position = sets.findIndex((set) => set.id === setId);
      const set = sets[position];
      if (!set || exercise.type !== "strength") return;
      setRemoved({
        workoutId,
        title: `Подход ${position + 1} удалён`,
        detail: `${exercise.name} · ${setParts(set, !!exercise.isBodyweight, false).join("")}`,
        restore: (current) =>
          current.map((item) =>
            item.id === id ? { ...item, sets: insertOnce(item.sets, position, set) } : item,
          ),
      });
    } else {
      const result = cardio
        ? describeCardioGoal(cardio)
        : `${sets.length} ${setLabels(sets.length).label}`;
      setRemoved({
        workoutId,
        title: "Упражнение удалено",
        detail: result ? `${exercise.name} · ${result}` : exercise.name,
        restore: (current) => insertOnce(current, index, block),
      });
    }
  }

  function undoRemoval() {
    if (!removed || removed.workoutId !== active?.id) return;
    edit(removed.restore);
    setRemoved(null);
  }

  function markSet(blockId: string, setId: string, completed: boolean) {
    const block = items.find((item) => item.id === blockId);
    const set = block?.sets.find((item) => item.id === setId);
    if (!active || !set || block?.exercise.type !== "strength" || (completed && !canComplete(set)))
      return;
    actions.editSets(blockId, (sets) => setCompleted(sets, setId, completed));
    if (completed && !set.completed) vibrate(30);
    rest.mark(active.id, blockId, setId, set.completed, completed);
  }

  function add(exercises: Exercise[]) {
    const blocks = exercises.map((exercise) =>
      newExerciseBlock(exercise, { repeat: !!active?.sourceWorkout }),
    );
    if (!blocks.length) return;
    addedBlockRef.current = blocks.map((block) => block.id);
    edit((current) => [...current, ...blocks]);
  }

  function replace(block: WorkoutExercise, exercise: Exercise) {
    if (!active || block.exercise.id === exercise.id) return;
    // History hints, plan goals and in-flight saves all refer to the old block ID.
    const replacement = newExerciseBlock(exercise);
    if (exercise.type === "strength") replacement.sets = [newSet()];
    addedBlockRef.current = [replacement.id];
    edit((current) => current.map((item) => (item.id === block.id ? replacement : item)));
    if (rest.timer?.blockId === block.id) rest.setTimer(null);
  }

  function resolveSelection(append: boolean) {
    if (append)
      edit((current) => {
        const known = new Set(current.map((block) => block.id));
        return [...current, ...selection.filter((block) => !known.has(block.id))];
      });
    setSelection(() => []);
  }

  return {
    items,
    active,
    restored: editor.restored,
    removed: removed?.workoutId === active?.id ? removed : null,
    rememberRemoval,
    undoRemoval,
    locked: status === "starting",
    add,
    replace,
    ...actions,
    rest,
    markSet,
    pendingSelection: active ? selection : [],
    resolveSelection,
  };
}
