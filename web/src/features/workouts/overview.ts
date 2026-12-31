import type { paths } from "../../shared/api/schema";
import { validCalendarCounts } from "../calendar/api";
import type { ActiveWorkout } from "./api";
import { describeCardioGoal } from "./cardio";
import { workoutToday } from "./details";
import { displayValue, validMetric } from "./metrics";
import { setLabels } from "./sets";
import { validSummarySets } from "./summary";
import { validDate, validStartedAt, workoutNameError } from "./validation";

const endpoint = "/api/v1/workouts/overview" satisfies keyof paths;
export type WorkoutOverview =
  paths[typeof endpoint]["get"]["responses"][200]["content"]["application/json"];
export type OverviewPlan = WorkoutOverview["plans"][number];
export type OverviewActive = NonNullable<WorkoutOverview["activeWorkout"]>;
export type OverviewCompleted = NonNullable<WorkoutOverview["lastCompleted"]>;

export function overviewMetrics(exercise: OverviewPlan["exercises"][number]) {
  const { setCount } = exercise;
  return setCount ? `${setCount} ${setLabels(setCount).label}` : describeCardioGoal(exercise);
}

export function activeProgress({
  setCount,
  completedSetCount,
  cardioCompleted,
}: OverviewActive["exercises"][number]) {
  if (setCount) return `${completedSetCount} из ${setCount}`;
  return cardioCompleted ? "Готово" : "Впереди";
}

export function completedMetrics(exercise: OverviewCompleted["exercises"][number]) {
  if (!exercise.sets.length) return describeCardioGoal(exercise);
  return exercise.sets
    .map(({ weightGrams, reps }) => `${displayValue("weightGrams", weightGrams) || "—"} × ${reps}`)
    .join(" · ");
}

function activeRecord(record: OverviewActive, confirmed?: ActiveWorkout): OverviewActive {
  // A save can finish after the editor has been collapsed and the overview loaded.
  if (confirmed?.id !== record.id || confirmed.version <= record.version) return record;
  return workoutPreview(confirmed);
}

export function workoutPreview({
  id,
  name,
  date,
  startedAt,
  version,
  exercises,
}: ActiveWorkout): OverviewActive {
  return {
    id,
    name,
    date,
    startedAt,
    version,
    exercises: exercises.map(({ exercise, sets, cardio }, index) => ({
      position: index + 1,
      name: exercise.name,
      type: exercise.type,
      setCount: sets.length,
      completedSetCount: sets.filter((set) => set.completed).length,
      cardioCompleted: cardio?.completed ?? false,
    })),
  };
}

type HomeState =
  | { kind: "planned" | "first" }
  | { kind: "active"; record: OverviewActive }
  | { kind: "completed"; record: OverviewCompleted };

export function homeState(
  overview: WorkoutOverview,
  confirmed?: ActiveWorkout,
  draft?: Pick<ActiveWorkout, "id" | "date"> | null,
): HomeState {
  if (overview.activeWorkout) {
    const record = activeRecord(overview.activeWorkout, confirmed);
    // Keep the date and clock in sync with the editor during a slow save.
    if (
      draft?.id === record.id &&
      draft.date !== confirmed?.date &&
      validDate(draft.date) &&
      draft.date <= workoutToday(record.startedAt, Date.now())
    )
      return { kind: "active", record: { ...record, date: draft.date } };
    return { kind: "active", record };
  }
  if (overview.plannedCount > 0) return { kind: "planned" };
  if (overview.lastCompleted) return { kind: "completed", record: overview.lastCompleted };
  return { kind: "first" };
}

function validRecord(record: OverviewPlan | OverviewCompleted | OverviewActive) {
  return (
    typeof record?.id === "string" &&
    /^[1-9][0-9]*$/.test(record.id) &&
    Number.isInteger(record.version) &&
    record.version > 0 &&
    record.version <= 2147483647 &&
    typeof record.name === "string" &&
    !workoutNameError(record.name) &&
    Array.isArray(record.exercises) &&
    record.exercises.every(
      (item) =>
        typeof item?.name === "string" &&
        item.name.trim() &&
        Array.from(item.name).length <= 100 &&
        Number.isSafeInteger(item.setCount) &&
        item.setCount >= 0,
    )
  );
}

function validMetrics(item: OverviewPlan["exercises"][number]) {
  return (
    validMetric("durationMinutes", item.durationMinutes) &&
    validMetric("distanceMeters", item.distanceMeters) &&
    (!item.setCount || (item.durationMinutes === null && item.distanceMeters === null))
  );
}

function validActive({ activeWorkout: record, hasActiveWorkout }: Partial<WorkoutOverview>) {
  if (record === null) return hasActiveWorkout === false;
  return (
    hasActiveWorkout === true &&
    !!record &&
    validRecord(record) &&
    validStartedAt(record.startedAt) &&
    typeof record.date === "string" &&
    validDate(record.date) &&
    record.exercises.every(
      (item, index) =>
        item.position === index + 1 &&
        Number.isSafeInteger(item.completedSetCount) &&
        item.completedSetCount >= 0 &&
        item.completedSetCount <= item.setCount &&
        (item.type === "strength"
          ? item.cardioCompleted === false
          : item.type === "cardio" &&
            item.setCount === 0 &&
            typeof item.cardioCompleted === "boolean"),
    )
  );
}

function validLastCompleted({ lastCompleted: record, lastCompletedId }: Partial<WorkoutOverview>) {
  if (record === null) return lastCompletedId === null;
  return (
    !!record &&
    validRecord(record) &&
    record.id === lastCompletedId &&
    typeof record.date === "string" &&
    validDate(record.date) &&
    record.exercises.length > 0 &&
    record.exercises.every(
      (item, i, items) =>
        Number.isSafeInteger(item.position) &&
        item.position > (i === 0 ? 0 : items[i - 1].position) &&
        validMetrics(item) &&
        validSummarySets(item.sets) &&
        item.sets.length === item.setCount &&
        (item.setCount > 0 || item.durationMinutes !== null),
    )
  );
}

function isOverview(value: unknown, date: string): value is WorkoutOverview {
  if (!value || typeof value !== "object") return false;
  const data = value as Partial<WorkoutOverview>;
  // Date-only strings are parsed at UTC midnight, independent of the device's timezone.
  const day = new Date(date);
  const monday = day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  const nextMonday = day.setUTCDate(day.getUTCDate() + 7);
  return (
    data.date === date &&
    validActive(data) &&
    !!data.week &&
    validCalendarCounts(data.week, (key) => {
      const time = Date.parse(key);
      return time >= monday && time < nextMonday;
    }) &&
    data.plannedCount === (data.week.days.find((day) => day.date === date)?.plannedCount ?? 0) &&
    Array.isArray(data.plans) &&
    data.plans.length === data.plannedCount &&
    data.plans.every(
      (plan, i, plans) =>
        validRecord(plan) &&
        plan.exercises.every(validMetrics) &&
        (i === 0 || BigInt(plan.id) > BigInt(plans[i - 1].id)),
    ) &&
    (data.week.completedCount === 0 || data.lastCompletedId !== null) &&
    validLastCompleted(data)
  );
}

export async function readOverview(date: string, signal: AbortSignal) {
  try {
    const response = await fetch(`${endpoint}?date=${date}`, {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    });
    if (response.status === 401) return "unauthorized";
    if (response.status === 200) {
      const data: unknown = await response.json();
      if (isOverview(data, date)) return data;
    }
  } catch {
    // Network failures and invalid JSON leave the diary available for retry.
  }
  return "unavailable";
}
