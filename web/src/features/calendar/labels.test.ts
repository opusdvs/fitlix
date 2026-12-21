import { expect, it } from "vitest";
import { calendarTotal, completedResult, dayRecords, planStatus, missedExercises } from "./labels";

it.each([
  [0, 0, "Нет тренировок", "нет тренировок"],
  [1, 0, "1 занятие", "завершено 1 занятие"],
  [0, 2, "2 плана", "2 плана"],
  [3, 1, "3 занятия · 1 план", "завершено 3 занятия, 1 план"],
  [11, 12, "11 занятий · 12 планов", "завершено 11 занятий, 12 планов"],
  [21, 25, "21 занятие · 25 планов", "завершено 21 занятие, 25 планов"],
] as const)("describes %i completed and %i planned", (completedCount, plannedCount, total, day) => {
  const counts = { completedCount, plannedCount };
  expect(calendarTotal(counts)).toBe(total);
  expect(dayRecords(counts)).toBe(day);
});

it.each([
  [1, 1, 0, null, "1 упражнение · 1 подход"],
  [2, 3, 20, 3200, "2 упражнения · 3 подхода"],
  [5, 11, 0, null, "5 упражнений · 11 подходов"],
  [1, 0, 25, 4000, "25 мин · 4 км"],
  [2, 0, 45, 3250, "45 мин · 3,25 км"],
  [1, 0, 20, null, "20 мин"],
  [0, 0, 0, null, "Завершено"],
] as const)(
  "summarizes %i blocks, %i sets, %i min, %s m",
  (exerciseCount, setCount, durationMinutes, distanceMeters, label) => {
    expect(completedResult({ exerciseCount, setCount, durationMinutes, distanceMeters })).toBe(
      label,
    );
  },
);

it("marks only plans before the device's local day as missed", () => {
  const today = new Date(2027, 0, 1);
  expect(planStatus(new Date(2026, 11, 31), today)).toBe("Пропущено");
  expect(planStatus(today, today)).toBe("Запланировано");
  expect(planStatus(new Date(2027, 0, 2), today)).toBe("Запланировано");
});

it("pairs goals with their own block even when names repeat", () => {
  expect(
    missedExercises(
      ["Жим лёжа", "Бег", "Жим лёжа", "Бег"],
      [
        { setCount: 3, durationMinutes: null },
        { setCount: 0, durationMinutes: 20 },
        { setCount: 1, durationMinutes: null },
        { setCount: 0, durationMinutes: null },
      ],
    ),
  ).toEqual(["Жим лёжа · 3 подхода", "Бег · 20 мин", "Жим лёжа · 1 подход", "Бег"]);
});
