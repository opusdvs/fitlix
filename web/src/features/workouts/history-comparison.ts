import { formatWorkoutDate, previousDate } from "./details";
import { comparisonAnchor, isSummary, summaryPath } from "./summary";
import { describeChanges } from "./summary-changes";

export type HistoryComparison = {
  dates: string;
  description: string;
  anchor: string;
};

function comparisonDates(previous: string, current: string) {
  if (previous === current) return previousDate(current, "long");
  if (previous.slice(0, 4) !== current.slice(0, 4))
    return `${formatWorkoutDate(previous)} и ${formatWorkoutDate(current)}`;
  const first =
    previous.slice(0, 7) === current.slice(0, 7)
      ? Number(previous.slice(8))
      : previousDate(previous, "long");
  return `${first} и ${previousDate(current, "long")}`;
}

export async function loadHistoryComparison(
  workoutId: string,
  exerciseId: string,
  signal: AbortSignal,
): Promise<HistoryComparison | "unauthorized" | null> {
  try {
    const response = await fetch(summaryPath.replace("{id}", workoutId), {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    });
    if (response.status === 401) return "unauthorized";
    if (response.status !== 200) return null;
    const data: unknown = await response.json();
    if (!isSummary(data, workoutId)) return null;
    const item = data.exercises.find(
      (block) => block.exerciseId === exerciseId && block.comparison,
    );
    if (!item?.comparison) return null;
    const description = describeChanges([item]);
    if (!description) return null;
    return {
      dates: comparisonDates(item.comparison.date, data.date),
      description,
      anchor: comparisonAnchor(item),
    };
  } catch {
    // The workout list remains available without the optional comparison.
    return null;
  }
}
