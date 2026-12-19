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
export const exercises = {
  href: "/app/exercises",
  title: "Упражнения",
  caption: "Запись тренировки",
  error: "Не удалось загрузить упражнения",
};
export const profile = {
  href: "/app/profile",
  title: "Профиль",
  caption: "Мой аккаунт",
  error: "Не удалось загрузить профиль",
};

export function sectionFor(pathname: string): Section {
  return (
    [home, calendar, workout, exercises, profile].find((section) => section.href === pathname) ??
    home
  );
}
