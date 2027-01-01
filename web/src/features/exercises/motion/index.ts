import type { Exercise } from "../api";
import type { Motion } from "./pose";
import { arms } from "./arms";
import { cardio } from "./cardio";
import { core } from "./core";
import { legs } from "./legs";
import { lower } from "./lower";
import { paused } from "./paused";
import { presses } from "./presses";
import { pulls } from "./pulls";
import { upper } from "./upper";

export const motions = new Map<string, Motion>(
  Object.entries({
    ...lower,
    ...upper,
    ...cardio,
    ...presses,
    ...pulls,
    ...legs,
    ...arms,
    ...core,
    "Жим штанги лёжа с паузой": paused(
      upper["Жим штанги лёжа"],
      "Атлет опускает штангу к груди, удерживает её неподвижно одну секунду и выжимает вверх.",
    ),
    "Приседания со штангой на плечах с паузой": paused(
      lower["Приседания со штангой на плечах"],
      "Атлет приседает со штангой на плечах, на секунду задерживается внизу и встаёт.",
    ),
  }),
);

export type MotionExercise = Pick<Exercise, "name" | "isPersonal">;

export function exerciseMotion(exercise: MotionExercise) {
  return exercise.isPersonal ? undefined : motions.get(exercise.name);
}
