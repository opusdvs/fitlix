import type { Exercise } from "../api";
import { cardio } from "./cardio";
import { lower } from "./lower";
import type { Motion } from "./pose";
import { upper } from "./upper";

export const motions = new Map<string, Motion>(Object.entries({ ...lower, ...upper, ...cardio }));

export type MotionExercise = Pick<Exercise, "name" | "isPersonal">;

export function exerciseMotion(exercise: MotionExercise) {
  return exercise.isPersonal ? undefined : motions.get(exercise.name);
}
