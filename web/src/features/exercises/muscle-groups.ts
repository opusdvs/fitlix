import type { components } from "../../shared/api/schema";

export const muscleGroupLabels: Record<components["schemas"]["MuscleGroup"], string> = {
  chest: "Грудь",
  back: "Спина",
  shoulders: "Плечи",
  arms: "Руки",
  legs: "Ноги",
  glutes: "Ягодицы",
  abs: "Пресс",
};

export const muscleGroups = Object.keys(
  muscleGroupLabels,
) as components["schemas"]["MuscleGroup"][];
