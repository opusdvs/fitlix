import type { components, paths } from "../../shared/api/schema";
import { validMetric } from "./metrics";
import { validDate, validStartedAt } from "./validation";

export const summaryPath = "/api/v1/workouts/{id}/summary" satisfies keyof paths;
export type WorkoutSummary = components["schemas"]["WorkoutSummary"];
export type ExerciseRecords = components["schemas"]["ExerciseRecords"];
export const recordMetrics = ["weightGrams", "reps"] as const;
export type SummaryExercise = components["schemas"]["WorkoutSummaryExercise"];
export type WorkoutBlockResult = components["schemas"]["WorkoutBlockResult"];

export function comparisonAnchor({ exerciseId, position }: SummaryExercise) {
  return `exercise-${exerciseId}-${position}`;
}

function positive(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function validSet(set: components["schemas"]["WorkoutSummarySet"]) {
  return (
    !!set &&
    positive(set.number) &&
    validMetric("weightGrams", set.weightGrams) &&
    set.reps !== null &&
    validMetric("reps", set.reps)
  );
}

function validCardio(value: unknown): value is components["schemas"]["WorkoutSummaryCardio"] {
  return (
    !!value &&
    typeof value === "object" &&
    "durationMinutes" in value &&
    value.durationMinutes !== null &&
    validMetric("durationMinutes", value.durationMinutes) &&
    "distanceMeters" in value &&
    validMetric("distanceMeters", value.distanceMeters)
  );
}

function validDelta(delta: unknown, current: number | null, previous: number | null) {
  return delta === (current === null || previous === null ? null : current - previous);
}

function validComparison(item: SummaryExercise) {
  const comparison = item.comparison;
  if (comparison === undefined) return true;
  if (!comparison || typeof comparison.date !== "string" || !validDate(comparison.date))
    return false;
  if ("cardio" in item) {
    if (!("cardio" in comparison) || "sets" in comparison) return false;
    const change = comparison.cardio;
    return (
      validCardio(change?.previous) &&
      validDelta(
        change.durationMinutesDelta,
        item.cardio.durationMinutes,
        change.previous.durationMinutes,
      ) &&
      validDelta(
        change.distanceMetersDelta,
        item.cardio.distanceMeters,
        change.previous.distanceMeters,
      )
    );
  }
  if (
    !("sets" in comparison) ||
    "cardio" in comparison ||
    !Array.isArray(comparison.sets) ||
    !comparison.sets.length
  )
    return false;
  const sets = new Map(item.sets.map((set) => [set.number, set]));
  return comparison.sets.every((change, i, changes) => {
    const previous = change?.previous;
    if (!validSet(previous) || (i && previous.number <= changes[i - 1].previous.number))
      return false;
    const current = sets.get(previous.number);
    return (
      !!current &&
      validDelta(change.repsDelta, current.reps, previous.reps) &&
      validDelta(change.weightGramsDelta, current.weightGrams, previous.weightGrams)
    );
  });
}

export function validSummarySets(
  value: unknown,
): value is components["schemas"]["WorkoutSummarySet"][] {
  return (
    Array.isArray(value) &&
    value.every((set, i, sets) => validSet(set) && (!i || set.number > sets[i - 1].number))
  );
}

export function isBlockResult(value: unknown): value is WorkoutBlockResult {
  if (!value || typeof value !== "object" || !("position" in value) || !positive(value.position))
    return false;
  if ("cardio" in value) {
    return !("sets" in value) && validCardio(value.cardio);
  }
  return "sets" in value && validSummarySets(value.sets) && value.sets.length > 0;
}

function validGrams(value: unknown) {
  return typeof value === "string" && /^(0|[1-9]\d*)$/.test(value);
}

function isResult(value: unknown): value is SummaryExercise {
  return (
    isBlockResult(value) &&
    "exerciseId" in value &&
    typeof value.exerciseId === "string" &&
    /^[1-9][0-9]*$/.test(value.exerciseId) &&
    "name" in value &&
    typeof value.name === "string" &&
    value.name.trim().length > 0 &&
    (!("volumeGramsBySet" in value) ||
      (!!value.volumeGramsBySet &&
        typeof value.volumeGramsBySet === "object" &&
        !Array.isArray(value.volumeGramsBySet) &&
        Object.values(value.volumeGramsBySet).every(validGrams))) &&
    ("cardio" in value || ("isBodyweight" in value && typeof value.isBodyweight === "boolean"))
  );
}

function validTiming(value: object) {
  if (!("durationSeconds" in value)) return !("startedAt" in value);
  return (
    typeof value.durationSeconds === "number" &&
    Number.isSafeInteger(value.durationSeconds) &&
    value.durationSeconds >= 0 &&
    "startedAt" in value &&
    validStartedAt(value.startedAt)
  );
}

type Volume = components["schemas"]["WorkoutVolume"];

function validTotals({ countedSets, completedSets, grams }: Partial<Volume>) {
  return (
    (countedSets === 0 || positive(countedSets)) &&
    (completedSets === 0 || positive(completedSets)) &&
    countedSets <= completedSets &&
    (countedSets === 0 ? grams === null : validGrams(grams))
  );
}

function validVolume(value: unknown, date: string) {
  if (!value || typeof value !== "object") return false;
  const volume = value as Volume;
  const { skippedSets, comparison } = volume;
  if (!validTotals(volume) || !(skippedSets === 0 || positive(skippedSets))) return false;
  if (comparison === undefined) return true;
  if (
    !comparison ||
    typeof comparison.date !== "string" ||
    !validDate(comparison.date) ||
    comparison.date > date ||
    !validTotals(comparison)
  )
    return false;
  if (
    volume.grams === null ||
    comparison.grams === null ||
    volume.countedSets !== volume.completedSets ||
    comparison.countedSets !== comparison.completedSets
  )
    return comparison.deltaGrams === null;
  return comparison.deltaGrams === String(BigInt(volume.grams) - BigInt(comparison.grams));
}

function validRecords(value: unknown, date: string, exercises: SummaryExercise[]) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const strength = exercises.filter((block) => "sets" in block);
  const positions = new Map(strength.map((block) => [block.position, block]));
  const ids = new Set(strength.map((block) => block.exerciseId));
  return Object.entries(value as Record<string, ExerciseRecords>).every(([id, records]) => {
    if (!ids.has(id) || !records?.reps) return false;
    return recordMetrics.every((metric) => {
      const record = records[metric];
      if (record === undefined) return metric === "weightGrams";
      if (
        !record ||
        typeof record.previousDate !== "string" ||
        !validDate(record.previousDate) ||
        record.previousDate > date ||
        record.previousValue === null ||
        !validMetric(metric, record.previousValue)
      )
        return false;
      const best = record.improvement;
      if (best === undefined) return true;
      if (!best || !positive(best.value) || best.value <= record.previousValue) return false;
      const block = positions.get(best.position);
      return (
        block?.exerciseId === id &&
        block.sets.some((set) => set.number === best.number && set[metric] === best.value)
      );
    });
  });
}

export function isSummary(value: unknown, id: string): value is WorkoutSummary {
  return (
    !!value &&
    typeof value === "object" &&
    "id" in value &&
    value.id === id &&
    "status" in value &&
    value.status === "completed" &&
    "version" in value &&
    positive(value.version) &&
    value.version <= 2147483647 &&
    "name" in value &&
    typeof value.name === "string" &&
    "notes" in value &&
    typeof value.notes === "string" &&
    "date" in value &&
    typeof value.date === "string" &&
    validDate(value.date) &&
    validTiming(value) &&
    (!("volume" in value) || validVolume(value.volume, value.date)) &&
    "isFirstWorkout" in value &&
    typeof value.isFirstWorkout === "boolean" &&
    "exercises" in value &&
    Array.isArray(value.exercises) &&
    value.exercises.length > 0 &&
    value.exercises.every(
      (item, i, items) =>
        isResult(item) && validComparison(item) && (!i || item.position > items[i - 1].position),
    ) &&
    (!("personalRecords" in value) ||
      validRecords(value.personalRecords, value.date, value.exercises))
  );
}

export function exerciseLabels(exercises: Pick<SummaryExercise, "name" | "position">[]) {
  const counts = new Map<string, number>();
  for (const { name } of exercises) counts.set(name, (counts.get(name) ?? 0) + 1);
  return exercises.map(({ name, position }) =>
    counts.get(name)! > 1 ? `${name} (позиция ${position})` : name,
  );
}
