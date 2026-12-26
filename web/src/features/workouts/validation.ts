import type { components } from "../../shared/api/schema";
import { validMetric } from "./metrics";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function workoutNameError(name: string) {
  if (Array.from(name).length > 100) return "В названии должно быть не больше 100 символов.";
  if (/\p{Cc}/u.test(name)) return "Удалите управляющие символы из названия.";
}

// Block IDs are unique in a workout. Set IDs need only be unique in their block.
export function hasUniqueIds(items: { id: string }[]) {
  const ids = new Set<string>();
  for (const item of items) {
    if (typeof item?.id !== "string" || !uuid.test(item.id) || ids.has(item.id)) return false;
    ids.add(item.id);
  }
  return true;
}

export function validDate(value: string) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !value.startsWith("0000") &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  );
}

export function validStartedAt(value: unknown): value is string {
  return (
    typeof value === "string" &&
    validDate(value.slice(0, 10)) &&
    /^.{10}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/.test(value) &&
    Number.isFinite(Date.parse(value))
  );
}

type Previous = components["schemas"]["PreviousWorkoutResult"];

function validReferenceMetrics(exercise: components["schemas"]["PlanExerciseInput"] | Previous) {
  if ("cardio" in exercise) {
    const { cardio } = exercise;
    return (
      !("sets" in exercise) &&
      !!cardio &&
      typeof cardio === "object" &&
      !("completed" in cardio) &&
      validMetric("durationMinutes", cardio.durationMinutes) &&
      validMetric("distanceMeters", cardio.distanceMeters)
    );
  }
  return (
    Array.isArray(exercise.sets) &&
    hasUniqueIds(exercise.sets) &&
    exercise.sets.every(
      (set) =>
        !("completed" in set) &&
        validMetric("weightGrams", set.weightGrams) &&
        validMetric("reps", set.reps),
    )
  );
}

export function validPreviousResults(value: unknown): value is Previous[] {
  return (
    Array.isArray(value) &&
    hasUniqueIds(value.map((item) => ({ id: item?.blockId }))) &&
    value.every(
      (item: Previous) =>
        typeof item.date === "string" &&
        validDate(item.date) &&
        validReferenceMetrics(item) &&
        ("cardio" in item
          ? item.cardio.durationMinutes !== null
          : item.sets.length > 0 && item.sets.every((set) => set.reps !== null)),
    )
  );
}

export function validPlanGoals(
  exercises: unknown,
): exercises is components["schemas"]["PlanExerciseInput"][] {
  return (
    Array.isArray(exercises) &&
    hasUniqueIds(exercises) &&
    exercises.every(
      (exercise) =>
        typeof exercise.exerciseId === "string" &&
        /^[1-9][0-9]*$/.test(exercise.exerciseId) &&
        validReferenceMetrics(exercise),
    )
  );
}
