import type { components } from "../../shared/api/schema";

type Counts = Pick<components["schemas"]["WorkoutCalendar"], "completedCount" | "plannedCount">;
const plurals = new Intl.PluralRules("ru");

function countLabel(count: number, one: string, few: string, many: string) {
  const form = plurals.select(count);
  return `${count} ${form === "one" ? one : form === "few" ? few : many}`;
}

function records({ completedCount, plannedCount }: Counts, prefix: string) {
  const parts: string[] = [];
  if (completedCount)
    parts.push(prefix + countLabel(completedCount, "занятие", "занятия", "занятий"));
  if (plannedCount) parts.push(countLabel(plannedCount, "план", "плана", "планов"));
  return parts;
}

export function monthTotal(counts: Counts) {
  return records(counts, "").join(" · ") || "Нет тренировок";
}

export function dayRecords(counts?: Counts) {
  return (counts && records(counts, "завершено ").join(", ")) || "нет тренировок";
}
