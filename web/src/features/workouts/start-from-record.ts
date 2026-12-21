import type { components, paths } from "../../shared/api/schema";
import { isActiveWorkout } from "./api";
import { isMissing } from "./plans";

const planPath = "/api/v1/workouts/{id}/plan/start" satisfies keyof paths;
const repeatPath = "/api/v1/workouts/{id}/repeat" satisfies keyof paths;
type StartOperation = paths[typeof planPath | typeof repeatPath]["post"];
export type StartConflict = StartOperation["responses"][409]["content"]["application/json"]["code"];
type SourceFields = "id" | "version" | "name" | "date" | "status";
export type PlanStart = Pick<components["schemas"]["WorkoutPlan"], SourceFields>;
export type RepeatStart = Pick<components["schemas"]["WorkoutSummary"], SourceFields>;
export type RecordStart = PlanStart | RepeatStart;

export async function startFromRecord(
  { id, version, status }: RecordStart,
  csrfToken: string,
  signal: AbortSignal,
) {
  const startPath = status === "planned" ? planPath : repeatPath;
  if (!/^[1-9][0-9]*$/.test(id)) return "invalid";
  const body: components["schemas"]["StartFromWorkout"] = {
    version,
    utcOffsetMinutes: -new Date().getTimezoneOffset(),
  };
  try {
    const response = await fetch(startPath.replace("{id}", id), {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
      body: JSON.stringify(body),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    });
    if (response.status === 400) return "invalid";
    if (response.status === 401) return "unauthorized";
    if (response.status === 403) return "forbidden";
    const data: unknown = await response.json();
    if (response.status === 404 && isMissing(data)) return "missing";
    if (
      response.status === 409 &&
      data &&
      typeof data === "object" &&
      "code" in data &&
      (data.code === "workout_active" ||
        (status === "planned" &&
          (data.code === "plan_changed" || data.code === "plan_exercise_changed")) ||
        (status === "completed" &&
          (data.code === "workout_changed" || data.code === "workout_exercise_changed")))
    )
      return data.code;
    if ((response.status === 200 || response.status === 201) && isActiveWorkout(data)) {
      if (
        status === "planned"
          ? data.sourcePlan
          : data.sourceWorkout?.id === id && data.sourceWorkout.version === version
      )
        return data;
    }
  } catch {
    // The same source version can be retried after losing the response.
  }
  return "unavailable";
}
