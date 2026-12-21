import type { components } from "../../shared/api/schema";
import { fetchWithSession } from "../auth/session";
import { hasHistoryCount, historyPath } from "../exercises/history";
import { isBlockResult } from "./summary";
import { validDate } from "./validation";

type History = Required<components["schemas"]["ExerciseHistory"]>;
export type HistoryWorkout = History["workouts"][number];

function isHistory(data: unknown, id: string): data is History {
  if (
    !hasHistoryCount(data, id) ||
    !("workouts" in data) ||
    !Array.isArray(data.workouts) ||
    data.workouts.length !== data.workoutCount
  )
    return false;
  const ids = new Set<string>();
  for (const item of data.workouts) {
    if (
      !item ||
      typeof item.id !== "string" ||
      !/^[1-9][0-9]*$/.test(item.id) ||
      ids.has(item.id) ||
      typeof item.name !== "string" ||
      typeof item.date !== "string" ||
      !validDate(item.date) ||
      !Array.isArray(item.results) ||
      item.results.length === 0 ||
      !item.results.every(
        (block: unknown, i: number) =>
          isBlockResult(block) && (!i || block.position > item.results[i - 1].position),
      )
    )
      return false;
    ids.add(item.id);
  }
  return true;
}

export async function fetchExerciseHistory(id: string): Promise<History | null> {
  if (!/^[1-9][0-9]*$/.test(id)) return null;
  const response = await fetchWithSession(historyPath, id);
  const data: unknown = await response.json();
  if (
    data &&
    typeof data === "object" &&
    "code" in data &&
    ((response.status === 404 && data.code === "exercise_not_found") ||
      (response.status === 400 && data.code === "invalid_request"))
  )
    return null;
  if (response.status !== 200 || !isHistory(data, id))
    throw new Error("Exercise history unavailable");
  return data;
}
