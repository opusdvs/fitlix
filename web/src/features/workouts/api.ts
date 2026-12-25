import { validSets, type SetDraft } from "./sets";
import { validCardio, type CardioDraft } from "./cardio";
import { validMetric, type Metric } from "./metrics";
import {
  validDate,
  hasUniqueIds,
  validPlanGoals,
  validPreviousResults,
  workoutNameError,
} from "./validation";
import { isExercise } from "../exercises/api";
import type { components, paths } from "../../shared/api/schema";

export const activeEndpoint = "/api/v1/workouts/active" satisfies keyof paths;
const endpoint = "/api/v1/workouts" satisfies keyof paths;
type SavedWorkout = components["schemas"]["ActiveWorkout"];
export type ActiveWorkout = Omit<SavedWorkout, "exercises"> & { exercises: WorkoutExercise[] };
export type WorkoutExercise = Omit<components["schemas"]["WorkoutExercise"], "sets" | "cardio"> & {
  sets: SetDraft[];
  cardio?: CardioDraft;
};
// A saved plan has no personal/catalog metadata and retains its original goal type.
export type EditableBlock = Omit<WorkoutExercise, "exercise"> & {
  exercise: Pick<WorkoutExercise["exercise"], "id" | "type" | "name"> & {
    isBodyweight?: boolean;
    isPersonal?: boolean;
  };
};
export type Section = "details" | "exercises";

function draftMetric(field: Metric, value: unknown) {
  return typeof value === "string" || validMetric(field, value);
}

function isSetList(value: unknown, draft: boolean): boolean {
  if (!Array.isArray(value) || !hasUniqueIds(value)) return false;
  if (!draft) return validSets(value);
  return value.every(
    ({ weightGrams, reps, completed }) =>
      draftMetric("weightGrams", weightGrams) &&
      draftMetric("reps", reps) &&
      typeof completed === "boolean",
  );
}

function validResult({ exercise, sets, cardio }: EditableBlock, draft = false) {
  if (draft && exercise.type === "cardio")
    return (
      sets.length === 0 &&
      !!cardio &&
      typeof cardio.completed === "boolean" &&
      draftMetric("durationMinutes", cardio.durationMinutes) &&
      draftMetric("distanceMeters", cardio.distanceMeters)
    );
  return exercise.type === "cardio"
    ? sets.length === 0 && validCardio(cardio)
    : cardio === undefined;
}

function isList(value: unknown, draft: boolean) {
  return (
    Array.isArray(value) &&
    hasUniqueIds(value) &&
    value.every(
      (block) =>
        isExercise(block.exercise) && isSetList(block.sets, draft) && validResult(block, draft),
    )
  );
}

export function validInputs(blocks: WorkoutExercise[]): blocks is SavedWorkout["exercises"];
export function validInputs(
  blocks: EditableBlock[],
): blocks is (Omit<EditableBlock, "sets" | "cardio"> &
  Pick<SavedWorkout["exercises"][number], "sets" | "cardio">)[];
export function validInputs(blocks: EditableBlock[]) {
  return blocks.every((block) => validSets(block.sets) && validResult(block));
}

function selection(
  blocks: SavedWorkout["exercises"],
): components["schemas"]["WorkoutExerciseList"] {
  return blocks.map(({ id, exercise, sets, cardio }) => ({
    id,
    exerciseId: exercise.id,
    ...(exercise.type === "strength" ? { sets } : { cardio }),
  }));
}

export { validDate } from "./validation";

export function isActiveWorkout(value: unknown): value is SavedWorkout {
  return isWorkout(value, false);
}

export function isWorkoutDraft(value: unknown): value is ActiveWorkout {
  return isWorkout(value, true);
}

function validSourcePlan(plan: unknown) {
  return (
    !!plan &&
    typeof plan === "object" &&
    "date" in plan &&
    typeof plan.date === "string" &&
    validDate(plan.date) &&
    "name" in plan &&
    typeof plan.name === "string" &&
    !workoutNameError(plan.name)
  );
}

function validSourceWorkout(source: unknown) {
  if (!source || typeof source !== "object") return false;
  const { id, version, date } = source as Partial<NonNullable<SavedWorkout["sourceWorkout"]>>;
  return (
    typeof id === "string" &&
    /^[1-9][0-9]*$/.test(id) &&
    typeof version === "number" &&
    Number.isInteger(version) &&
    version > 0 &&
    version <= 2147483647 &&
    typeof date === "string" &&
    validDate(date)
  );
}

function isWorkout(value: unknown, draft: boolean) {
  return (
    !!value &&
    typeof value === "object" &&
    "id" in value &&
    typeof value.id === "string" &&
    /^[1-9][0-9]*$/.test(value.id) &&
    "status" in value &&
    value.status === "active" &&
    "date" in value &&
    typeof value.date === "string" &&
    (validDate(value.date) || (draft && value.date === "")) &&
    "name" in value &&
    typeof value.name === "string" &&
    "notes" in value &&
    typeof value.notes === "string" &&
    "version" in value &&
    typeof value.version === "number" &&
    Number.isSafeInteger(value.version) &&
    value.version > 0 &&
    "exercises" in value &&
    isList(value.exercises, draft) &&
    (!("previousResults" in value) ||
      value.previousResults === undefined ||
      validPreviousResults(value.previousResults)) &&
    (!("sourceWorkout" in value) ||
      value.sourceWorkout === undefined ||
      (validSourceWorkout(value.sourceWorkout) &&
        (!("sourcePlan" in value) || value.sourcePlan === undefined) &&
        (!("planGoals" in value) || value.planGoals === undefined))) &&
    (!("sourcePlan" in value) ||
      value.sourcePlan === undefined ||
      (validSourcePlan(value.sourcePlan) &&
        "planGoals" in value &&
        value.planGoals !== undefined)) &&
    (!("planGoals" in value) || value.planGoals === undefined || validPlanGoals(value.planGoals)) &&
    "startedAt" in value &&
    typeof value.startedAt === "string" &&
    validDate(value.startedAt.slice(0, 10)) &&
    /^.{10}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/.test(value.startedAt) &&
    Number.isFinite(Date.parse(value.startedAt))
  );
}

export async function startWorkout(
  csrfToken: string,
  blocks: WorkoutExercise[],
  date?: string,
): Promise<ActiveWorkout | "invalid" | "unauthorized" | "forbidden" | "unavailable"> {
  if (!validInputs(blocks)) return "invalid";
  const body: components["schemas"]["StartWorkout"] = {
    utcOffsetMinutes: -new Date().getTimezoneOffset(),
    date,
    ...(blocks.length ? { exercises: selection(blocks) } : {}),
  };
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
      body: JSON.stringify(body),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    });
    if (response.status === 400) return "invalid";
    if (response.status === 401) return "unauthorized";
    if (response.status === 403) return "forbidden";
    if (response.status === 200 || response.status === 201) {
      const data: unknown = await response.json();
      if (isActiveWorkout(data)) return data;
    }
  } catch {
    // Retrying a lost response returns the existing workout.
  }
  return "unavailable";
}

type Failure = "unauthorized" | "forbidden" | "invalid" | "missing" | "unavailable";
export type SaveResult = ActiveWorkout | { conflict: ActiveWorkout } | Failure;

export async function saveWorkout(
  section: Section,
  workout: ActiveWorkout,
  csrfToken: string,
): Promise<SaveResult> {
  const { name, date, notes, version } = workout;
  let body: components["schemas"]["WorkoutDetails"] | components["schemas"]["WorkoutExercises"];
  if (section === "details") body = { name, date, notes, version };
  else {
    if (!validInputs(workout.exercises)) return "invalid";
    body = { version, exercises: selection(workout.exercises) };
  }
  return putWorkout(workout, section, body, csrfToken, isActiveWorkout);
}

type Completion = components["schemas"]["WorkoutCompletion"];

export function completeWorkout(workout: ActiveWorkout, csrfToken: string) {
  const body: components["schemas"]["CompleteWorkout"] = { version: workout.version };
  return putWorkout(
    workout,
    "completion",
    body,
    csrfToken,
    (value): value is Completion =>
      !!value &&
      typeof value === "object" &&
      "status" in value &&
      value.status === "completed" &&
      "date" in value &&
      value.date === workout.date &&
      "id" in value &&
      "version" in value,
  );
}

export type UpdateError = { conflict: ActiveWorkout } | Failure;

async function sendUpdate(
  id: string,
  section: Section | "completion" | "cancellation",
  body: object,
  csrfToken: string,
): Promise<Response | UpdateError> {
  const response = await fetch(`${endpoint}/${id}/${section}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
    body: JSON.stringify(body),
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  if (response.ok) return response;
  if (response.status === 401) return "unauthorized";
  if (response.status === 403) return "forbidden";
  if (response.status === 400) return "invalid";
  if (response.status === 404 || response.status === 409) {
    const data: unknown = await response.json();
    if (data && typeof data === "object" && "code" in data) {
      if (response.status === 404 && data.code === "workout_not_found") return "missing";
      if (
        response.status === 409 &&
        data.code === "workout_conflict" &&
        "workout" in data &&
        isActiveWorkout(data.workout) &&
        data.workout.id === id
      ) {
        return { conflict: data.workout };
      }
    }
  }
  return "unavailable";
}

async function putWorkout<T extends { id: string; version: number }>(
  { id, version }: ActiveWorkout,
  section: Section | "completion",
  body: object,
  csrfToken: string,
  validate: (value: unknown) => value is T,
): Promise<T | UpdateError> {
  try {
    const response = await sendUpdate(id, section, body, csrfToken);
    if (!(response instanceof Response)) return response;
    const data: unknown = await response.json();
    if (
      response.status === 200 &&
      validate(data) &&
      data.id === id &&
      data.version === version + 1
    ) {
      return data;
    }
  } catch {
    // Edits are reconciled before retry. Completion is idempotent for this version.
  }
  return "unavailable";
}

export async function cancelWorkout(
  { id, version }: ActiveWorkout,
  csrfToken: string,
): Promise<{ id: string } | UpdateError> {
  const body: components["schemas"]["CancelWorkout"] = { version };
  try {
    const result = await sendUpdate(id, "cancellation", body, csrfToken);
    if (result instanceof Response) return result.status === 204 ? { id } : "unavailable";
    if (result !== "missing") return result;
  } catch {
    // A lost response and a retry after deletion both need the same check.
  }
  const current = await readWorkout(id);
  if (current === "missing") return { id };
  if (typeof current === "string") return current;
  return current.version === version ? "unavailable" : { conflict: current };
}

export async function readWorkout(id: string): Promise<ActiveWorkout | Failure> {
  const active = await readActiveWorkout();
  return typeof active === "string" || active.id === id ? active : "missing";
}

export async function readActiveWorkout(signal?: AbortSignal): Promise<ActiveWorkout | Failure> {
  try {
    const timeout = AbortSignal.timeout(15000);
    const response = await fetch(activeEndpoint, {
      cache: "no-store",
      redirect: "error",
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    if (response.status === 401) return "unauthorized";
    if (response.status === 403) return "forbidden";
    if (response.status === 204) return "missing";
    if (response.status === 200) {
      const data: unknown = await response.json();
      if (isActiveWorkout(data)) return data;
    }
  } catch {
    // A failed read does not mean the workout has ended.
  }
  return "unavailable";
}
