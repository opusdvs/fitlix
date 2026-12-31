import { historyRoute } from "../../features/exercises/history";

export type Section = {
  href: string;
  title: string;
  error: string;
  caption?: string;
};

export const home = { href: "/app", title: "Мой дневник", error: "Не удалось загрузить дневник" };
export const calendar = {
  href: "/app/calendar",
  title: "Календарь",
  error: "Не удалось загрузить календарь",
};
export const workout = {
  href: "/app/workouts/new",
  title: "Новая тренировка",
  error: "Не удалось загрузить тренировку",
};
export const newPlan = {
  href: "/app/workouts/plans/new",
  title: "План тренировки",
  error: "Не удалось загрузить план тренировки",
};
export const editPlan = {
  href: "/app/workouts/plans/[id]/edit",
  title: "Изменить план",
  error: newPlan.error,
};
export const completedWorkout = {
  href: "/app/workouts/[id]",
  title: "Завершённая тренировка",
  error: "Не удалось загрузить тренировку",
};
export const editCompleted = {
  href: "/app/workouts/[id]/edit",
  title: "Правка записи",
  error: completedWorkout.error,
};
export const summary = {
  href: "/app/workouts/[id]/summary",
  title: "Итоги тренировки",
  error: "Не удалось загрузить итоги тренировки",
};
export const exercises = {
  href: "/app/exercises",
  title: "Упражнения",
  caption: "Запись тренировки",
  error: "Не удалось загрузить упражнения",
};
export const exerciseHistory = {
  href: historyRoute,
  title: "История упражнения",
  caption: "Каталог упражнений",
  error: "Не удалось загрузить историю упражнения",
};
export const profile = {
  href: "/app/profile",
  title: "Профиль",
  caption: "Мой аккаунт",
  error: "Не удалось загрузить профиль",
};

export function workoutTitle(name?: string, exercises: string[] = []) {
  if (name === undefined) return workout.title;
  if (name.trim()) return name.trim();
  if (!exercises.length) return "Активная тренировка";
  const [first, second] = exercises;
  const pair = second
    ? first + ", " + second.replace(/^[А-ЯЁ](?=[а-яё])/, (c) => c.toLowerCase())
    : first;
  return exercises.length > 2 ? pair + ` и ещё ${exercises.length - 2}` : pair;
}

export function sectionFor(pathname: string): Section {
  if (/^\/app\/exercises\/[^/]+\/history$/.test(pathname)) return exerciseHistory;
  if (pathname === workout.href) return workout;
  if (/^\/app\/workouts\/[^/]+$/.test(pathname)) return completedWorkout;
  if (/^\/app\/workouts\/[^/]+\/edit$/.test(pathname)) return editCompleted;
  if (/^\/app\/workouts\/plans\/[^/]+\/edit$/.test(pathname)) return editPlan;
  if (/^\/app\/workouts\/[^/]+\/summary$/.test(pathname)) return summary;
  return (
    [home, calendar, newPlan, exercises, profile].find((section) => section.href === pathname) ??
    home
  );
}
