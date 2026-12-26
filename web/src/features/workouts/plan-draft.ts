import type { components } from "../../shared/api/schema";
import { validInputs, type EditableBlock } from "./api";
import type { Plan } from "./plans";

export function planDraft(plan: Pick<Plan, "exercises">): EditableBlock[] {
  return plan.exercises.map((block) => {
    const exercise = { id: block.exerciseId, name: block.name, isPersonal: block.isPersonal };
    if ("cardio" in block)
      return {
        id: block.id,
        exercise: { ...exercise, type: "cardio" },
        sets: [],
        cardio: { ...block.cardio, completed: false },
      };
    return {
      id: block.id,
      exercise: { ...exercise, type: "strength", isBodyweight: block.isBodyweight },
      sets: block.sets.map((set) => ({ ...set, completed: false })),
    };
  });
}

// The fields share a draft format with the workout editor. Only goals go into a plan.
export function planGoals(
  items: EditableBlock[],
): components["schemas"]["PlanExerciseInput"][] | null {
  if (!validInputs(items)) return null;
  return items.map(({ id, exercise, sets, cardio }) => {
    const block = { id, exerciseId: exercise.id };
    if (cardio) {
      const { durationMinutes, distanceMeters } = cardio;
      return { ...block, cardio: { durationMinutes, distanceMeters } };
    }
    return { ...block, sets: sets.map(({ id, weightGrams, reps }) => ({ id, weightGrams, reps })) };
  });
}
