import type { components } from "../../shared/api/schema";
import { displayValue } from "../workouts/metrics";
import type { CalendarWorkout, PlanSummary } from "./api";

export type Counts = Pick<
  components["schemas"]["WorkoutCalendar"],
  "completedCount" | "plannedCount"
>;
const plurals = new Intl.PluralRules("ru");

function countLabel(count: number, one: string, few: string, many: string) {
  const form = plurals.select(count);
  return `${count} ${form === "one" ? one : form === "few" ? few : many}`;
}

export function exerciseCountLabel(count: number) {
  return countLabel(count, "упражнение", "упражнения", "упражнений");
}

function records({ completedCount, plannedCount }: Counts, prefix: string) {
  const parts: string[] = [];
  if (completedCount)
    parts.push(prefix + countLabel(completedCount, "занятие", "занятия", "занятий"));
  if (plannedCount) parts.push(countLabel(plannedCount, "план", "плана", "планов"));
  return parts;
}

export function calendarTotal(counts: Counts, empty = "Нет тренировок") {
  return records(counts, "").join(" · ") || empty;
}

export function dayRecords(counts?: Counts) {
  return (counts && records(counts, "завершено ").join(", ")) || "нет тренировок";
}

type Result = Extract<CalendarWorkout, { status: "completed" }>["result"];

export function completedResult({
  exerciseCount,
  setCount,
  durationMinutes,
  distanceMeters,
}: Result) {
  if (setCount) {
    return [
      exerciseCountLabel(exerciseCount),
      countLabel(setCount, "подход", "подхода", "подходов"),
    ].join(" · ");
  }
  if (!durationMinutes) return "Завершено";
  const minutes = durationMinutes + " мин";
  return distanceMeters === null
    ? minutes
    : minutes + " · " + displayValue("distanceMeters", distanceMeters) + " км";
}

export function planStatus(selected: Date, today: Date) {
  return selected < today ? "Пропущено" : "Запланировано";
}

export function missedExercises(names: string[], goals: PlanSummary["goals"]) {
  return names.map((name, index) => {
    const { setCount, durationMinutes } = goals[index];
    if (setCount) return name + " · " + countLabel(setCount, "подход", "подхода", "подходов");
    return durationMinutes ? name + " · " + durationMinutes + " мин" : name;
  });
}
