import { expect, it } from "vitest";
import type { components } from "../../shared/api/schema";
import { filterExercises } from "./filter-exercises";

const items: components["schemas"]["Exercise"][] = [
  { isPersonal: false, id: "1", name: "Бег", type: "cardio" },
  { isPersonal: true, id: "2", name: "Жим гантелей лёжа", type: "strength", muscleGroup: "chest" },
  { isPersonal: true, id: "3", name: "Жим ногами", type: "strength", muscleGroup: "legs" },
  { isPersonal: false, id: "4", name: "Жим штанги лёжа", type: "strength", muscleGroup: "chest" },
  { isPersonal: true, id: "5", name: "Отжимания от пола", type: "strength", muscleGroup: "chest" },
];

it("matches every fragment of the name in any order and preserves catalog order", () => {
  expect(filterExercises(items, "  ЛЕЖА  \t жиМ ", { type: "all" })).toEqual([items[1], items[3]]);
  expect(filterExercises(items, "гант лёж", { type: "all" })).toEqual([items[1]]);
  expect(filterExercises(items, "бёг", { type: "all" })).toEqual([items[0]]);
  expect(filterExercises(items, "грудь", { type: "all" })).toEqual([]);
});

it("ignores whitespace-only queries and filters by type", () => {
  expect(filterExercises(items, "  ", { type: "all" })).toEqual(items);
  expect(filterExercises(items, "", { type: "cardio" })).toEqual([items[0]]);
  expect(filterExercises(items, "", { type: "strength" })).toEqual(items.slice(1));
});

it("combines the name, type and muscle group", () => {
  expect(filterExercises(items, "жим", { type: "strength", muscleGroup: "legs" })).toEqual([
    items[2],
  ]);
  expect(filterExercises(items, "отжим", { type: "strength", muscleGroup: "chest" })).toEqual([
    items[4],
  ]);
  expect(filterExercises(items, "жим", { type: "cardio" })).toEqual([]);
});

it("keeps personal exercises in catalog order across types", () => {
  const cardio = { isPersonal: true, id: "6", name: "Ходьба в гору", type: "cardio" } as const;
  const catalog = [...items, cardio];
  expect(filterExercises(catalog, "", { type: "all", personalOnly: true })).toEqual([
    items[1],
    items[2],
    items[4],
    cardio,
  ]);
  expect(filterExercises(catalog, "", { type: "cardio", personalOnly: true })).toEqual([cardio]);
  expect(filterExercises(items, "", { type: "cardio", personalOnly: true })).toEqual([]);
});

it("combines personal ownership with name and muscle group", () => {
  const filter = { type: "strength", muscleGroup: "chest", personalOnly: true } as const;
  expect(filterExercises(items, "жим", filter)).toEqual([items[1], items[4]]);
  expect(filterExercises(items, "лежа жим", filter)).toEqual([items[1]]);
});

it("combines favorites with ownership, search, type and muscle group", () => {
  const starred = [items[0], items[1], items[2], items[3]].map((item) => ({
    ...item,
    isFavorite: true,
  }));
  const catalog = [...starred, items[4]];
  expect(filterExercises(catalog, "", { type: "all", favoritesOnly: true })).toEqual(starred);
  expect(
    filterExercises(catalog, "жим", {
      type: "strength",
      muscleGroup: "chest",
      personalOnly: true,
      favoritesOnly: true,
    }),
  ).toEqual([starred[1]]);
});
