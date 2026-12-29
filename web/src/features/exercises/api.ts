import type { components, paths } from "../../shared/api/schema";
import { validDate } from "../workouts/validation";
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
    (!("isFavorite" in value) || typeof value.isFavorite === "boolean") &&
    (!("note" in value) || (typeof value.note === "string" && value.note.trim().length > 0)) &&
    "name" in value &&
    typeof value.name === "string" &&
    value.name.trim().length > 0 &&
    "type" in value &&
    ((value.type === "cardio" && !("muscleGroup" in value) && !("isBodyweight" in value)) ||
      (value.type === "strength" &&
        (!("isBodyweight" in value) || typeof value.isBodyweight === "boolean") &&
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

export type CatalogData = {
  exercises: Exercise[];
  recent: components["schemas"]["RecentExercise"][];
};

export async function readExercises(response: Response): Promise<CatalogData> {
  if (response.status !== 200) throw new Error("Exercise catalog unavailable");
  const data: unknown = await response.json();
  if (
    !data ||
    typeof data !== "object" ||
    !("exercises" in data) ||
    !Array.isArray(data.exercises) ||
    !data.exercises.every(isExercise)
  ) {
    throw new Error("Invalid exercise catalog");
  }
  const recent = "recent" in data ? data.recent : [];
  const available = new Set(data.exercises.map((item) => item.id));
  if (
    !Array.isArray(recent) ||
    !recent.every(
      (item) =>
        typeof item?.date === "string" && validDate(item.date) && available.delete(item.exerciseId),
    )
  ) {
    throw new Error("Invalid recent exercises");
  }
  return { exercises: data.exercises, recent };
}

export async function loadCatalog(signal: AbortSignal) {
  try {
    const response = await fetch(endpoint, {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    });
    if (response.status === 401) return "unauthorized" as const;
    return await readExercises(response);
  } catch {
    return "unavailable" as const;
  }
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

type FavoriteBody =
  paths["/api/v1/exercises/{id}/favorite"]["put"]["requestBody"]["content"]["application/json"];

type NoteBody =
  paths["/api/v1/exercises/{id}/note"]["put"]["requestBody"]["content"]["application/json"];

async function exerciseAction(
  id: string,
  csrfToken: string,
  action:
    | { path: "favorite"; body: FavoriteBody }
    | { path: "archive" }
    | { path: "note"; body: NoteBody | null },
  signal?: AbortSignal,
): Promise<Failure | null> {
  const headers = new Headers({ "X-CSRF-Token": csrfToken });
  const body = "body" in action ? action.body : undefined;
  if (body) headers.set("Content-Type", "application/json");
  const timeout = AbortSignal.timeout(15000);
  try {
    const response = await fetch(`${endpoint}/${id}/${action.path}`, {
      method: body === null ? "DELETE" : "PUT",
      headers,
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
      redirect: "error",
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    return response.status === 204 ? null : await failure(response, id);
  } catch {
    return "unavailable";
  }
}

export function setExerciseNote(
  id: string,
  note: string | null,
  csrfToken: string,
  signal: AbortSignal,
) {
  return exerciseAction(
    id,
    csrfToken,
    { path: "note", body: note === null ? null : { note } },
    signal,
  );
}

export async function setExerciseFavorite(
  id: string,
  isFavorite: boolean,
  csrfToken: string,
): Promise<"saved" | Failure> {
  const error = await exerciseAction(id, csrfToken, { path: "favorite", body: { isFavorite } });
  return error ?? "saved";
}

export async function archiveExercise(
  id: string,
  csrfToken: string,
): Promise<"archived" | Failure> {
  const error = await exerciseAction(id, csrfToken, { path: "archive" });
  return error ?? "archived";
}
