import { renderToStaticMarkup } from "react-dom/server";
import { usePathname } from "next/navigation";
import { expect, it, vi } from "vitest";
import { ErrorState } from "../../shared/ui";
import DiaryError from "./error";
import Loading from "./loading";

vi.mock("next/navigation", () => ({ usePathname: vi.fn() }));
vi.mock("../../shared/ui", { spy: true });

it("announces loading once and hides decorative placeholders", () => {
  const html = renderToStaticMarkup(<Loading />);
  expect(html).toContain('role="status"');
  expect(html).toContain('aria-label="Загрузка"');
  expect(html).toContain('aria-busy="true"');
  expect(html.match(/aria-hidden="true"/g)).toHaveLength(2);
});

it.each([
  ["/app", "дневник"],
  ["/app/calendar", "календарь"],
  ["/app/exercises", "упражнения"],
  ["/app/workouts/new", "тренировку"],
  ["/app/profile", "профиль"],
])("provides the route retry action and a specific error on %s", (path, subject) => {
  vi.mocked(usePathname).mockReturnValue(path);
  const retry = vi.fn();
  const html = renderToStaticMarkup(<DiaryError retry={retry} />);
  expect(html).toContain('role="alert"');
  expect(html).toContain(`Не удалось загрузить ${subject}`);
  expect(html).toContain("Повторить</button>");
  expect(retry).not.toHaveBeenCalled();
  expect(vi.mocked(ErrorState).mock.lastCall?.[0].onRetry).toBe(retry);
});
