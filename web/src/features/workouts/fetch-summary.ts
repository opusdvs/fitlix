import { fetchWithSession } from "../auth/session";
import { isSummary, summaryPath, type WorkoutSummary } from "./summary";

export async function fetchWorkoutSummary(id: string): Promise<WorkoutSummary | null> {
  if (!/^[1-9][0-9]*$/.test(id)) return null;
  const response = await fetchWithSession(summaryPath, id);
  const data: unknown = await response.json();
  if (
    data &&
    typeof data === "object" &&
    "code" in data &&
    ((response.status === 404 && data.code === "workout_not_found") ||
      (response.status === 400 && data.code === "invalid_request"))
  )
    return null;
  if (response.status !== 200 || !isSummary(data, id))
    throw new Error("Workout summary unavailable");
  return data;
}
