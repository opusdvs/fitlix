import type { components } from "../../shared/api/schema";
import { validMetric, type MetricDraft } from "./metrics";
import { isSummary, summaryPath, type SummaryExercise, type WorkoutSummary } from "./summary";

type Update = components["schemas"]["UpdateWorkoutSummary"];
type SetDraft = { number: number; weightGrams: MetricDraft; reps: MetricDraft };
export type ResultDraft =
  | { position: number; sets: SetDraft[] }
  | { position: number; cardio: { durationMinutes: MetricDraft; distanceMeters: MetricDraft } };

export function editableResults(exercises: SummaryExercise[]): ResultDraft[] {
  return exercises.map((item) =>
    "cardio" in item
      ? { position: item.position, cardio: { ...item.cardio } }
      : { position: item.position, sets: item.sets.map((set) => ({ ...set })) },
  );
}

export function validResults(results: ResultDraft[]): results is Update["exercises"] {
  return results.every((item) =>
    "cardio" in item
      ? item.cardio.durationMinutes !== null &&
        validMetric("durationMinutes", item.cardio.durationMinutes) &&
        validMetric("distanceMeters", item.cardio.distanceMeters)
      : item.sets.every(
          ({ weightGrams, reps }) =>
            reps !== null && validMetric("reps", reps) && validMetric("weightGrams", weightGrams),
        ),
  );
}

function confirmed(saved: WorkoutSummary, input: Update) {
  return (
    saved.version === input.version + 1 &&
    saved.date === input.date &&
    saved.name === input.name &&
    saved.notes === input.notes &&
    saved.exercises.length === input.exercises.length &&
    saved.exercises.every((item, index) => {
      const expected = input.exercises[index];
      if (item.position !== expected.position) return false;
      if ("cardio" in item)
        return (
          "cardio" in expected &&
          item.cardio.durationMinutes === expected.cardio.durationMinutes &&
          item.cardio.distanceMeters === expected.cardio.distanceMeters
        );
      return (
        "sets" in expected &&
        item.sets.length === expected.sets.length &&
        item.sets.every(
          (set, i) =>
            set.number === expected.sets[i].number &&
            set.reps === expected.sets[i].reps &&
            set.weightGrams === expected.sets[i].weightGrams,
        )
      );
    })
  );
}

export async function saveSummary(
  id: string,
  input: Update,
  csrfToken: string,
  signal: AbortSignal,
) {
  const result = await changeSummary(id, { method: "PUT", input }, csrfToken, signal);
  return result === "ok" ? "saved" : result;
}

export async function deleteSummary(
  id: string,
  version: number,
  csrfToken: string,
  signal: AbortSignal,
) {
  const result = await changeSummary(id, { method: "DELETE", version }, csrfToken, signal);
  return result === "ok" ? "deleted" : result;
}

type SummaryChange = { method: "PUT"; input: Update } | { method: "DELETE"; version: number };

async function changeSummary(
  id: string,
  change: SummaryChange,
  csrfToken: string,
  signal: AbortSignal,
) {
  const path = summaryPath.replace("{id}", id);
  const version = change.method === "PUT" ? change.input.version : change.version;
  const headers = { "X-CSRF-Token": csrfToken };
  const write =
    change.method === "PUT"
      ? {
          method: "PUT",
          headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify(change.input),
        }
      : { method: "DELETE", headers };
  // A lost response can mean the write committed. Verify it before offering a retry.
  for (const request of [write, { method: "GET" }]) {
    if (signal.aborted) break;
    try {
      const { method } = request;
      const response = await fetch(method === "DELETE" ? path + "?version=" + version : path, {
        ...request,
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
      });
      if (method === "DELETE" && response.status === 204) return "ok";
      if (response.status === 401) return "unauthorized";
      if (response.status === 403) return "forbidden";
      if (response.status === 400) return "invalid";
      const data: unknown = await response.json();
      if (
        response.status === 404 &&
        data &&
        typeof data === "object" &&
        "code" in data &&
        data.code === "workout_not_found"
      )
        return method === "GET" && change.method === "DELETE" ? "ok" : "missing";
      if (
        response.status === 409 &&
        data &&
        typeof data === "object" &&
        "code" in data &&
        data.code === "summary_conflict" &&
        "summary" in data &&
        isSummary(data.summary, id)
      ) {
        return change.method === "PUT" && confirmed(data.summary, change.input) ? "ok" : "conflict";
      }
      if (method !== "DELETE" && response.status === 200 && isSummary(data, id)) {
        if (change.method === "PUT" && confirmed(data, change.input)) return "ok";
        if (data.version !== version) return "conflict";
      }
    } catch {
      // The verification request may also fail while offline.
    }
  }
  return "unavailable";
}
