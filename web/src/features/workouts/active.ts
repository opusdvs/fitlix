import { fetchWithSession } from "../auth/session";
import { activeEndpoint, isActiveWorkout, type ActiveWorkout } from "./api";

export async function fetchActiveWorkout(): Promise<ActiveWorkout | null> {
  const response = await fetchWithSession(activeEndpoint);
  if (response.status === 204) return null;
  if (response.status !== 200) throw new Error("Active workout unavailable");
  const data: unknown = await response.json();
  if (!isActiveWorkout(data)) throw new Error("Invalid active workout");
  return data;
}
