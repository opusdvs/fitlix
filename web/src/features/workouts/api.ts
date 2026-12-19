import type { components, paths } from "../../shared/api/schema";

export const activeEndpoint = "/api/v1/workouts/active" satisfies keyof paths;
const endpoint = "/api/v1/workouts" satisfies keyof paths;
export type ActiveWorkout = components["schemas"]["ActiveWorkout"];

export function isActiveWorkout(value: unknown): value is ActiveWorkout {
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
    /^\d{4}-\d{2}-\d{2}$/.test(value.date) &&
    "startedAt" in value &&
    typeof value.startedAt === "string" &&
    value.startedAt.startsWith(value.date + "T") &&
    /(Z|[+-]\d{2}:\d{2})$/.test(value.startedAt) &&
    Number.isFinite(Date.parse(value.startedAt))
  );
}

export async function startWorkout(
  csrfToken: string,
): Promise<ActiveWorkout | "unauthorized" | "forbidden" | "unavailable"> {
  const body: components["schemas"]["StartWorkout"] = {
    utcOffsetMinutes: -new Date().getTimezoneOffset(),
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
