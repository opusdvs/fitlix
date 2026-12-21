import type { WorkoutExercise } from "./api";
import { cardioParts } from "./cardio";
import { setLabels } from "./sets";

export function completionSummary(blocks: WorkoutExercise[]) {
  const counts = new Map<string, number>();
  for (const { exercise } of blocks) {
    counts.set(exercise.name, (counts.get(exercise.name) ?? 0) + 1);
  }
  return blocks.flatMap(({ id, exercise, sets, cardio }, index) => {
    const name =
      counts.get(exercise.name) === 1 ? exercise.name : `${exercise.name} (позиция ${index + 1})`;
    if (cardio) {
      if (!cardio.completed) return [];
      return [
        { id, name, result: cardioParts(cardio, cardio.distanceMeters !== null, false).join("") },
      ];
    }
    const count = sets.filter((set) => set.completed).length;
    return count ? [{ id, name, result: `${count} ${setLabels(count).label}` }] : [];
  });
}
