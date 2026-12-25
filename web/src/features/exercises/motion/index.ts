import { cardio } from "./cardio";
import { lower } from "./lower";
import type { Motion } from "./pose";
import { upper } from "./upper";

export const motions = new Map<string, Motion>(Object.entries({ ...lower, ...upper, ...cardio }));

// Saved plans only carry the name. The catalog reserves shared names for built-in exercises.
export function exerciseMotion(exercise: { name: string; isPersonal?: boolean }) {
  return exercise.isPersonal ? undefined : motions.get(exercise.name);
}
