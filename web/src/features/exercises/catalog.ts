import { redirect } from "next/navigation";
import { sessionHeaders } from "../auth/session";
import { endpoint, isExercise, type Exercise } from "./api";

export async function fetchExercises(): Promise<Exercise[]> {
  const headers = await sessionHeaders();
  if (!headers) redirect("/login");
  const response = await fetch(process.env.API_ORIGIN + endpoint, {
    headers,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(4000),
  });
  if (response.status === 401) redirect("/login");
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
