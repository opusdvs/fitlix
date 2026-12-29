import type { components } from "../../shared/api/schema";
import { displayValue, validMetric, type MetricDraft } from "./metrics";

export type CardioResult = components["schemas"]["CardioResult"];
export type CardioField = "durationMinutes" | "distanceMeters";
export type CardioDraft = Omit<CardioResult, CardioField> & Record<CardioField, MetricDraft>;

export const emptyCardio: CardioResult = {
  durationMinutes: null,
  distanceMeters: null,
  completed: false,
};

export function validCardio(value: unknown): value is CardioResult {
  return (
    !!value &&
    typeof value === "object" &&
    "durationMinutes" in value &&
    validMetric("durationMinutes", value.durationMinutes) &&
    "distanceMeters" in value &&
    validMetric("distanceMeters", value.distanceMeters) &&
    "completed" in value &&
    typeof value.completed === "boolean" &&
    (!value.completed || value.durationMinutes !== null)
  );
}

export function hasCardioData(cardio?: CardioDraft) {
  return !!cardio && (cardio.durationMinutes !== null || cardio.distanceMeters !== null);
}

export function cardioMetrics({ durationMinutes, distanceMeters }: Pick<CardioDraft, CardioField>) {
  const metrics = [];
  if (typeof durationMinutes === "number") metrics.push(`${durationMinutes} мин`);
  if (typeof distanceMeters === "number")
    metrics.push(`${displayValue("distanceMeters", distanceMeters)} км`);
  return metrics;
}

export function describeCardioGoal(goal: Pick<CardioDraft, CardioField>) {
  return cardioMetrics(goal).join(" · ");
}

export function cardioParts(cardio: CardioDraft, showDistance: boolean, showMark: boolean) {
  const { durationMinutes, distanceMeters, completed } = cardio;
  const parts = [durationMinutes === null ? "—" : durationMinutes + " мин"];
  if (showDistance)
    parts.push(", ", (displayValue("distanceMeters", distanceMeters) || "—") + " км");
  if (showMark) parts.push(completed ? " (выполнено)" : " (не выполнено)");
  return parts;
}

export function describeCardio(cardio: CardioDraft) {
  return cardioParts(cardio, cardio.distanceMeters !== null, cardio.completed).join("");
}
