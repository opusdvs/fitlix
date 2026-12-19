import { fetchWithSession } from "../auth/session";
import { endpoint, isExercise, type Exercise } from "./api";

export async function fetchExercises(): Promise<Exercise[]> {
  const response = await fetchWithSession(endpoint);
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
  return data.exercises;
}
