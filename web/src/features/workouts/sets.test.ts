import { displayValue, parseValue } from "./metrics";
import { expect, it } from "vitest";
import { countSets, describeSets } from "./sets";

it("reports zero sets before any are added and when only cardio remains", () => {
  expect(countSets([])).toEqual({ completed: 0, total: 0 });
  expect(countSets([{ sets: [] }])).toEqual({ completed: 0, total: 0 });
});

it("counts marked and empty sets across separate occurrences of the same exercise", () => {
  const empty = { id: "1", weightGrams: null, reps: null, completed: false };
  const done = { ...empty, id: "2", reps: 10, completed: true };
  const blocks = [{ sets: [empty, done] }, { sets: [] }, { sets: [done, { ...empty, reps: 8 }] }];
  expect(countSets(blocks)).toEqual({ completed: 2, total: 4 });
});

it("counts a marked set without weight as complete", () => {
  const set = { id: "1", weightGrams: null, reps: 12, completed: true };
  expect(countSets([{ sets: [set] }])).toEqual({ completed: 1, total: 1 });
});

it("distinguishes marked sets with identical numbers in the conflict summary", () => {
  const set = { id: "1", weightGrams: null, reps: 10, completed: false };
  expect(describeSets([set, { ...set, id: "2", completed: true }])).toBe(
    "1. — × 10, 2. — × 10 (выполнен)",
  );
});

it("converts kilograms exactly in both locales and keeps empty fields distinct from zero", () => {
  expect(parseValue("weightGrams", "")).toBeNull();
  expect(parseValue("reps", "")).toBeNull();
  expect(parseValue("weightGrams", "0")).toBe(0);
  expect(parseValue("weightGrams", "62,5")).toBe(62500);
  expect(parseValue("weightGrams", "1.001")).toBe(1001);
  expect(parseValue("weightGrams", "2147483,647")).toBe(2147483647);
  expect(displayValue("weightGrams", 1001)).toBe("1,001");
  expect(displayValue("weightGrams", 62500)).toBe("62,5");
  expect(displayValue("weightGrams", null)).toBe("");
  expect(parseValue("reps", "12")).toBe(12);
});

it("retains unfinished and invalid text for correction without rounding or truncating", () => {
  for (const raw of ["-1", "1e2", "2,", "0.0001", "2147483.648", " "]) {
    expect(parseValue("weightGrams", raw)).toBe(raw);
  }
  for (const raw of ["0", "-1", "2,5", "2147483648", "1.0", "1e1"]) {
    expect(parseValue("reps", raw)).toBe(raw);
  }
});
