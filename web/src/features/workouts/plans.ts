import type { components, paths } from "../../shared/api/schema";
import { fieldErrors } from "./details";
import { validPlanGoals, workoutNameError } from "./validation";

const endpoint = "/api/v1/workouts/plans" satisfies keyof paths;
export const planPath = "/api/v1/workouts/{id}/plan" satisfies keyof paths;
type CreatePlan = components["schemas"]["CreateWorkoutPlan"];
export type Plan = components["schemas"]["WorkoutPlan"];
export type PlanCopy = components["schemas"]["WorkoutPlanCopy"];
const positiveId = /^[1-9][0-9]*$/;

export function isPlan(value: unknown): value is Plan {
  if (!value || typeof value !== "object") return false;
  const plan = value as Partial<Plan>;
  const { date, name, notes } = plan;
  return (
    typeof plan.id === "string" &&
    positiveId.test(plan.id) &&
    plan.status === "planned" &&
    typeof date === "string" &&
    typeof name === "string" &&
    typeof notes === "string" &&
    Object.keys(fieldErrors({ date, name, notes })).length === 0 &&
    isPlanCopy(plan)
  );
}

export function isPlanCopy(value: unknown): value is PlanCopy {
  if (!value || typeof value !== "object") return false;
  const plan = value as Partial<PlanCopy>;
  return (
    typeof plan.name === "string" &&
    !workoutNameError(plan.name) &&
    typeof plan.version === "number" &&
    Number.isInteger(plan.version) &&
    plan.version > 0 &&
    plan.version <= 2147483647 &&
    validPlanGoals(plan.exercises) &&
    plan.exercises.every(
      ({ name, isPersonal, isBodyweight }) =>
        typeof name === "string" &&
        name.trim() !== "" &&
        Array.from(name).length <= 100 &&
        typeof isPersonal === "boolean" &&
        typeof isBodyweight === "boolean",
    )
  );
}

function matchesExercise(
  saved: components["schemas"]["PlanExerciseInput"],
  input: components["schemas"]["PlanExerciseInput"],
) {
  if (saved.id !== input.id || saved.exerciseId !== input.exerciseId) return false;
  if ("cardio" in input)
    return (
      "cardio" in saved &&
      saved.cardio.durationMinutes === input.cardio.durationMinutes &&
      saved.cardio.distanceMeters === input.cardio.distanceMeters
    );
  return (
    "sets" in saved &&
    saved.sets.length === input.sets.length &&
    saved.sets.every((set, index) => {
      const expected = input.sets[index];
      return (
        set.id === expected.id &&
        set.weightGrams === expected.weightGrams &&
        set.reps === expected.reps
      );
    })
  );
}

type UpdatePlan = components["schemas"]["UpdateWorkoutPlan"];

export function matchesPlan(
  plan: Plan,
  input: Pick<CreatePlan, "date" | "name" | "notes" | "exercises">,
) {
  const exercises = input.exercises ?? [];
  return (
    plan.date === input.date &&
    plan.name === (input.name ?? "") &&
    plan.notes === (input.notes ?? "") &&
    plan.exercises.length === exercises.length &&
    plan.exercises.every((exercise, index) => matchesExercise(exercise, exercises[index]))
  );
}

export async function createPlan(input: CreatePlan, csrfToken: string, signal: AbortSignal) {
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
      body: JSON.stringify(input),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    });
    if (response.status === 400) return "invalid";
    if (response.status === 401) return "unauthorized";
    if (response.status === 403) return "forbidden";
    if (response.status === 409) return "conflict";
    if (response.status === 201 || response.status === 200) {
      const plan: unknown = await response.json();
      if (isPlan(plan) && plan.version === 1 && matchesPlan(plan, input)) return "saved";
    }
  } catch {
    // A missing response does not tell us whether the plan was inserted.
  }
  return "unavailable";
}

export async function readPlan(id: string, signal: AbortSignal) {
  if (!positiveId.test(id)) return "unavailable";
  try {
    const response = await fetch(planPath.replace("{id}", id), {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    });
    if (response.status === 401) return "unauthorized";
    if (response.status === 404 && isMissing(await response.json())) return "missing";
    if (response.status === 200) {
      const plan: unknown = await response.json();
      if (isPlan(plan) && plan.id === id) return plan;
    }
  } catch {
    // Keep the calendar summary visible until the plan can be read.
  }
  return "unavailable";
}

export function isMissing(value: unknown) {
  return (
    !!value && typeof value === "object" && "code" in value && value.code === "workout_not_found"
  );
}

export type PlanChange =
  { method: "PUT"; input: UpdatePlan } | { method: "DELETE"; version: number };

export async function changePlan(
  id: string,
  change: PlanChange,
  csrfToken: string,
  signal: AbortSignal,
) {
  if (!positiveId.test(id)) return "invalid";
  const update = change.method === "PUT";
  const version = update ? change.input.version : change.version;
  const path = planPath.replace("{id}", id);
  const headers = { "X-CSRF-Token": csrfToken };

  function confirmed(current: Plan) {
    return (
      update &&
      current.id === id &&
      current.version === version + 1 &&
      matchesPlan(current, change.input)
    );
  }

  try {
    const response = await fetch(update ? path : path + "?version=" + version, {
      ...(update
        ? {
            method: "PUT",
            headers: { ...headers, "Content-Type": "application/json" },
            body: JSON.stringify(change.input),
          }
        : { method: "DELETE", headers }),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    });
    if (response.status === 400) return "invalid";
    if (response.status === 401) return "unauthorized";
    if (response.status === 403) return "forbidden";
    if (!update && response.status === 204) return "saved";
    if (response.status === 404 && isMissing(await response.json())) return "missing";
    if (response.status === 409) {
      const data: unknown = await response.json();
      if (
        data &&
        typeof data === "object" &&
        "code" in data &&
        data.code === "plan_conflict" &&
        "plan" in data &&
        isPlan(data.plan) &&
        data.plan.id === id
      )
        return confirmed(data.plan) ? "saved" : "conflict";
    }
    if (update && response.status === 200) {
      const data: unknown = await response.json();
      if (isPlan(data) && confirmed(data)) return "saved";
    }
  } catch {
    // The transaction may have committed before the response was lost.
  }
  if (signal.aborted) return "unavailable";
  const current = await readPlan(id, signal);
  if (!update && current === "missing") return "saved";
  if (typeof current === "string") return current;
  if (confirmed(current)) return "saved";
  return current.version === version ? "unavailable" : "conflict";
}

// A calendar summary doesn't contain the full goals required by PUT.
export async function readPlanForMove(
  source: Pick<Plan, "id" | "version" | "date">,
  signal: AbortSignal,
) {
  const plan = await readPlan(source.id, signal);
  if (typeof plan === "string") return plan;
  if (plan.version !== source.version || plan.date !== source.date) return "conflict";
  const { name, notes, version } = plan;
  const exercises = plan.exercises.map((block) => {
    const { id, exerciseId } = block;
    return "cardio" in block
      ? { id, exerciseId, cardio: block.cardio }
      : { id, exerciseId, sets: block.sets };
  });
  return { version, name, notes, exercises };
}
