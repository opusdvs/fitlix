import type { components } from "../../shared/api/schema";
import { displayValue, validMetric, type MetricDraft } from "./metrics";

export type WorkoutSet = components["schemas"]["WorkoutSet"];
export type SetField = "weightGrams" | "reps";
export type SetDraft = Omit<WorkoutSet, SetField> & Record<SetField, MetricDraft>;

export function newSet(): WorkoutSet {
  return { id: crypto.randomUUID(), weightGrams: null, reps: null, completed: false };
}

export function validSets(sets: SetDraft[]): sets is WorkoutSet[] {
  return sets.every(
    ({ weightGrams, reps, completed }) =>
      typeof completed === "boolean" &&
      (!completed || reps !== null) &&
      validMetric("weightGrams", weightGrams) &&
      validMetric("reps", reps),
  );
}

export function filled(set: SetDraft) {
  return set.weightGrams !== null || set.reps !== null;
}

export function canComplete(set: SetDraft) {
  return set.reps !== null && validSets([set]);
}

export function setCompleted(sets: SetDraft[], id: string, completed: boolean) {
  return sets.map((set) =>
    set.id === id && (!completed || canComplete(set)) ? { ...set, completed } : set,
  );
}

const plurals = new Intl.PluralRules("ru");

export function setLabels(count: number) {
  const form = plurals.select(count);
  return {
    label: form === "one" ? "подход" : form === "few" ? "подхода" : "подходов",
    unit: form === "one" ? "подхода" : "подходов",
  };
}

export function countSets(blocks: { sets: SetDraft[] }[]) {
  let total = 0;
  let completed = 0;
  for (const { sets } of blocks) {
    total += sets.length;
    for (const set of sets) {
      if (set.completed) completed++;
    }
  }
  return { completed, total };
}

export function setParts(set: SetDraft, extra: boolean, showMark: boolean) {
  const weight =
    set.weightGrams === null
      ? "—"
      : (extra ? "+" : "") + displayValue("weightGrams", set.weightGrams) + " кг";
  const parts = [weight, " × ", String(set.reps ?? "—")];
  if (showMark) parts.push(set.completed ? " (выполнен)" : " (не выполнен)");
  return parts;
}

export function describeSets(sets: SetDraft[], extra = false) {
  return sets
    .map((set, index) => index + 1 + ". " + setParts(set, extra, set.completed).join(""))
    .join(", ");
}
