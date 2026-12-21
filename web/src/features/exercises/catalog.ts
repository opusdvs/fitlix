import { fetchWithSession } from "../auth/session";
import { endpoint, readExercises } from "./api";

export async function fetchExercises() {
  return readExercises(await fetchWithSession(endpoint));
}
