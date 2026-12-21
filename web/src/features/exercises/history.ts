import type { components, paths } from "../../shared/api/schema";
import { isExercise } from "./api";

export const historyRoute = "/app/exercises/[id]/history";
export const historyPath = "/api/v1/exercises/{id}/history" satisfies keyof paths;

export function historyHref(id: string) {
  return historyRoute.replace("[id]", id);
}

const plurals = new Intl.PluralRules("ru");

export function workoutCountLabel(count: number) {
  const form = plurals.select(count);
  return (
    count + " " + (form === "one" ? "тренировка" : form === "few" ? "тренировки" : "тренировок")
  );
}

export async function loadWorkoutCount(id: string, signal: AbortSignal) {
  try {
    const response = await fetch(historyPath.replace("{id}", id) + "?countOnly=true", {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    });
    if (response.status === 401) return "unauthorized" as const;
    const data: unknown = await response.json();
    if (response.status === 200 && hasHistoryCount(data, id)) return data.workoutCount;
  } catch {
    // Keep editing available when the count cannot be loaded.
  }
  return "unavailable" as const;
}

export function hasHistoryCount(
  value: unknown,
  id: string,
): value is Pick<components["schemas"]["ExerciseHistory"], "exercise" | "workoutCount"> {
  return (
    !!value &&
    typeof value === "object" &&
    "exercise" in value &&
    isExercise(value.exercise) &&
    value.exercise.id === id &&
    "workoutCount" in value &&
    typeof value.workoutCount === "number" &&
    Number.isSafeInteger(value.workoutCount) &&
    value.workoutCount >= 0
  );
}
