import { expect, it } from "vitest";
import { dayRecords, monthTotal } from "./labels";

it.each([
  [0, 0, "Нет тренировок", "нет тренировок"],
  [1, 0, "1 занятие", "завершено 1 занятие"],
  [0, 2, "2 плана", "2 плана"],
  [3, 1, "3 занятия · 1 план", "завершено 3 занятия, 1 план"],
  [11, 12, "11 занятий · 12 планов", "завершено 11 занятий, 12 планов"],
  [21, 25, "21 занятие · 25 планов", "завершено 21 занятие, 25 планов"],
] as const)("describes %i completed and %i planned", (completedCount, plannedCount, total, day) => {
  const counts = { completedCount, plannedCount };
  expect(monthTotal(counts)).toBe(total);
  expect(dayRecords(counts)).toBe(day);
});
