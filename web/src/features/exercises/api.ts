import type { components, paths } from "../../shared/api/schema";
import { muscleGroupLabels } from "./muscle-groups";

export const endpoint = "/api/v1/exercises" satisfies keyof paths;
export type Exercise = components["schemas"]["Exercise"];

export function isExercise(value: unknown): value is Exercise {
  return (
    !!value &&
    typeof value === "object" &&
    "id" in value &&
    typeof value.id === "string" &&
    /^[1-9][0-9]*$/.test(value.id) &&
    "isPersonal" in value &&
    typeof value.isPersonal === "boolean" &&
    "name" in value &&
    typeof value.name === "string" &&
    value.name.trim().length > 0 &&
    "type" in value &&
    ((value.type === "cardio" && !("muscleGroup" in value)) ||
      (value.type === "strength" &&
        "muscleGroup" in value &&
        typeof value.muscleGroup === "string" &&
        Object.hasOwn(muscleGroupLabels, value.muscleGroup)))
  );
}

type Draft = components["schemas"]["CreateExercise"];
type Failure = "invalid" | "unauthorized" | "forbidden" | "missing" | "unavailable";

async function failure(response: Response, id?: string): Promise<Failure> {
  if (response.status === 400) return "invalid";
  if (response.status === 401) return "unauthorized";
  if (response.status === 403) return "forbidden";
  // A proxy or an older API can also return 404. Only the catalog can confirm removal.
  if (id && response.status === 404) {
    const data: unknown = await response.json();
    if (data && typeof data === "object" && "code" in data && data.code === "exercise_not_found") {
      return "missing";
    }
  }
  return "unavailable";
}

export async function saveExercise(
  body: Draft,
  csrfToken: string,
  id?: string,
): Promise<{ status: "saved" | "exists"; exercise: Exercise } | "duplicate" | Failure> {
  try {
    const response = await fetch(id ? `${endpoint}/${id}` : endpoint, {
      method: id ? "PUT" : "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
      body: JSON.stringify(body),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    });
    if (response.status === (id ? 200 : 201)) {
      const data: unknown = await response.json();
      if (isExercise(data) && data.isPersonal && (!id || data.id === id)) {
        return { status: "saved", exercise: data };
      }
    }
    if (response.status === 409) {
      const data: unknown = await response.json();
      if (data && typeof data === "object" && "code" in data && data.code === "exercise_exists") {
        if (id) return "duplicate";
        if ("exercise" in data && isExercise(data.exercise)) {
          return { status: "exists", exercise: data.exercise };
        }
      }
    }
    return await failure(response, id);
  } catch {
    return "unavailable";
  }
}

export async function deleteExercise(id: string, csrfToken: string): Promise<"deleted" | Failure> {
  try {
    const response = await fetch(`${endpoint}/${id}`, {
      method: "DELETE",
      headers: { "X-CSRF-Token": csrfToken },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    });
    return response.status === 204 ? "deleted" : await failure(response, id);
  } catch {
    return "unavailable";
  }
}
