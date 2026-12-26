import type { components } from "../../shared/api/schema";

type Exercise = components["schemas"]["Exercise"];

export type ExerciseFilter = { personalOnly?: boolean; favoritesOnly?: boolean } & (
  | { type: "all" | "cardio" }
  | { type: "strength"; muscleGroup?: components["schemas"]["MuscleGroup"] }
);

function normalize(text: string) {
  return text.toLowerCase().replaceAll("ё", "е");
}

export function filterExercises(items: Exercise[], query: string, filter: ExerciseFilter) {
  const terms = normalize(query).match(/\S+/g) ?? [];
  return items.filter((item) => {
    if (filter.personalOnly && !item.isPersonal) return false;
    if (filter.favoritesOnly && !item.isFavorite) return false;
    if (filter.type !== "all" && item.type !== filter.type) return false;
    if (filter.type === "strength" && filter.muscleGroup) {
      if (item.type !== "strength" || item.muscleGroup !== filter.muscleGroup) return false;
    }
    const name = normalize(item.name);
    return terms.every((term) => name.includes(term));
  });
}
