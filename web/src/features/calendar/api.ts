import type { components, paths } from "../../shared/api/schema";

const endpoint = "/api/v1/workouts/calendar" satisfies keyof paths;
export type WorkoutCalendar =
  paths[typeof endpoint]["get"]["responses"][200]["content"]["application/json"];
type CalendarDay = WorkoutCalendar["days"][number];
export type CalendarWorkout = CalendarDay["workouts"][number];
export type PlanSummary = Extract<CalendarWorkout, { status: "planned" }>;

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function validWorkouts(day: CalendarDay, ids: Set<string>) {
  const { workouts, plannedCount, completedCount } = day;
  if (!Array.isArray(workouts) || workouts.length !== plannedCount + completedCount) return false;
  for (const [index, item] of workouts.entries()) {
    if (
      typeof item?.id !== "string" ||
      !/^[1-9][0-9]*$/.test(item.id) ||
      ids.has(item.id) ||
      !isCount(item.version) ||
      item.version < 1 ||
      item.version > 2147483647 ||
      typeof item.name !== "string" ||
      item.status !== (index < plannedCount ? "planned" : "completed")
    )
      return false;
    ids.add(item.id);
    if (index && index !== plannedCount && BigInt(item.id) <= BigInt(workouts[index - 1].id))
      return false;
    if (item.status === "planned") {
      if (
        typeof item.notes !== "string" ||
        !Array.isArray(item.exercises) ||
        !item.exercises.every((name) => typeof name === "string" && name.trim()) ||
        !Array.isArray(item.goals) ||
        item.goals.length !== item.exercises.length ||
        !item.goals.every(
          (goal) =>
            isCount(goal?.setCount) &&
            (goal.durationMinutes === null ||
              (isCount(goal.durationMinutes) && goal.durationMinutes > 0)),
        )
      )
        return false;
    } else {
      const result = item.result;
      if (
        !isCount(result?.exerciseCount) ||
        !isCount(result.setCount) ||
        !isCount(result.durationMinutes) ||
        !(
          result.distanceMeters === null ||
          (isCount(result.distanceMeters) && result.distanceMeters > 0)
        )
      )
        return false;
    }
  }
  return true;
}

export function validCalendarCounts(
  data: components["schemas"]["WorkoutWeek"],
  inPeriod: (date: string) => boolean,
) {
  if (!Array.isArray(data.days)) return false;
  let completed = 0;
  let planned = 0;
  let previous = "";
  for (const day of data.days) {
    if (
      typeof day?.date !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(day.date) ||
      new Date(day.date).getUTCDate() !== Number(day.date.slice(8)) ||
      !inPeriod(day.date) ||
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

export function isCalendar(value: unknown, month: string): value is WorkoutCalendar {
  if (!value || typeof value !== "object") return false;
  const data = value as WorkoutCalendar;
  const ids = new Set<string>();
  return (
    data.month === month &&
    validCalendarCounts(data, (date) => date.startsWith(month + "-")) &&
    data.days.every((day) => validWorkouts(day, ids))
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
