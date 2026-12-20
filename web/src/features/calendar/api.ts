import type { paths } from "../../shared/api/schema";

const endpoint = "/api/v1/workouts/calendar" satisfies keyof paths;
export type WorkoutCalendar =
  paths[typeof endpoint]["get"]["responses"][200]["content"]["application/json"];

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export function isCalendar(value: unknown, month: string): value is WorkoutCalendar {
  if (!value || typeof value !== "object") return false;
  const data = value as Partial<WorkoutCalendar>;
  if (data.month !== month || !Array.isArray(data.days)) return false;
  let completed = 0;
  let planned = 0;
  let previous = "";
  for (const day of data.days) {
    if (
      typeof day?.date !== "string" ||
      !day.date.startsWith(month + "-") ||
      !/^\d{4}-\d{2}-\d{2}$/.test(day.date) ||
      new Date(day.date).getUTCDate() !== Number(day.date.slice(8)) ||
      day.date <= previous ||
      !isCount(day.completedCount) ||
      !isCount(day.plannedCount) ||
      !(day.completedCount || day.plannedCount)
    )
      return false;
    previous = day.date;
    completed += day.completedCount;
    planned += day.plannedCount;
  }
  return (
    isCount(data.completedCount) &&
    completed === data.completedCount &&
    isCount(data.plannedCount) &&
    planned === data.plannedCount
  );
}

export async function readCalendar(month: string, signal: AbortSignal) {
  try {
    const response = await fetch(`${endpoint}?month=${month}`, {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    });
    if (response.status === 401) return "unauthorized";
    if (response.status === 200) {
      const data: unknown = await response.json();
      if (isCalendar(data, month)) return data;
    }
  } catch {
    // Keep the month selectable when the network is unavailable.
  }
  return "unavailable";
}
