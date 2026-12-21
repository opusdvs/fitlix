import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import SummaryError from "./error";
import SummaryLoading from "./loading";
import SummaryNotFound from "./not-found";

let completionHref: string | null;
vi.mock("next/navigation", () => ({ usePathname: () => "/app/workouts/42/summary" }));
vi.mock("../../../../../features/workouts/workout", () => ({
  useWorkout: () => ({ completionHref }),
}));

beforeEach(() => {
  completionHref = "/app/workouts/42/summary";
});

it("keeps the saved status visible while loading the comparison", () => {
  const html = renderToStaticMarkup(<SummaryLoading />);
  expect(html).toMatch(/role="status"[^>]*>Сохранено<\/span>/);
  expect(html).toContain('aria-label="Загрузка итогов"');
  expect(html).toContain('aria-busy="true"');
  expect(html).not.toMatch(/role="alert"|Повторить/);
});

it("confirms the workout was saved when comparison fails and offers retry or the calendar", () => {
  const html = renderToStaticMarkup(<SummaryError retry={vi.fn()} />);
  expect(html).toMatch(/role="status"[^>]*>Сохранено<\/span>/);
  expect(html).toContain('role="alert"');
  expect(html).toContain("<h2>Итоги недоступны</h2>");
  expect(html).toContain("Тренировка сохранена. Не удалось загрузить результаты для сравнения.");
  expect(html).toContain("Повторить</button>");
  expect(html).toMatch(/<a [^>]*href="\/app\/calendar"[^>]*>Открыть календарь<\/a>/);
});

it.each([null, "/app/workouts/7/summary"])(
  "does not claim a save without matching confirmation (%s)",
  (href) => {
    completionHref = href;
    const loading = renderToStaticMarkup(<SummaryLoading />);
    const error = renderToStaticMarkup(<SummaryError retry={vi.fn()} />);
    expect(loading + error).not.toMatch(/Сохранено|Тренировка сохранена/);
    expect(error).toContain("Не удалось загрузить итоги тренировки");
    expect(error).toContain("Проверьте подключение к интернету и попробуйте ещё раз.");
    expect(error).toContain("Повторить</button>");
    expect(error).toContain('href="/app/calendar"');
  },
);

it("offers only the calendar for a missing or foreign workout", () => {
  const html = renderToStaticMarkup(<SummaryNotFound />);
  expect(html).toContain("В вашем дневнике нет такой завершённой тренировки.");
  expect(html).toContain('href="/app/calendar"');
  expect(html).not.toMatch(/Сохранено|Тренировка сохранена|Повторить/);
});
