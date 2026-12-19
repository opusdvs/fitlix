import { renderToStaticMarkup } from "react-dom/server";
import { cookies } from "next/headers";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SessionSync } from "../../../features/auth/session-sync";
import { WorkoutProvider } from "../../../features/workouts/workout";
import Exercises from "./page";

vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/app/exercises",
  useRouter: () => ({}),
  redirect: (url: string) => {
    throw new Error("Redirect " + url);
  },
}));

const fetcher = vi.fn();

beforeEach(() => {
  vi.stubEnv("API_ORIGIN", "http://api:8080");
  vi.mocked(cookies).mockResolvedValue({
    get: (name: string) => (name === "__Host-fitlix_session" ? { value: "ABCDE2" } : undefined),
  } as Awaited<ReturnType<typeof cookies>>);
  fetcher.mockResolvedValueOnce(
    Response.json({
      userId: "1",
      email: "athlete@example.com",
      name: null,
      csrfToken: "a".repeat(43),
    }),
  );
  vi.stubGlobal("fetch", fetcher);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  fetcher.mockReset();
});

async function renderCatalog(exercises: unknown[], from?: string) {
  fetcher.mockResolvedValueOnce(Response.json({ exercises }));
  const page = await Exercises({ searchParams: Promise.resolve({ from }) });
  return renderToStaticMarkup(
    <SessionSync sessionKey={page.props.sessionKey}>
      <WorkoutProvider csrfToken={"a".repeat(43)}>{page}</WorkoutProvider>
    </SessionSync>,
  );
}

it("renders an empty catalog only for an empty list from the authenticated API", async () => {
  const html = await renderCatalog([]);
  expect(html).toContain("Каталог пока пуст");
  expect(html).not.toContain('type="search"');
  expect(html).not.toContain("<ul");
  expect(html).toContain("Вернуться к тренировке");
  expect(fetcher).toHaveBeenLastCalledWith(
    "http://api:8080/api/v1/exercises",
    expect.objectContaining({
      headers: { Cookie: "__Host-fitlix_session=ABCDE2" },
      cache: "no-store",
      redirect: "error",
    }),
  );
  expect(html).not.toContain("ABCDE2");
});

it("redirects when the session expires between the two API requests", async () => {
  fetcher.mockResolvedValueOnce(new Response(null, { status: 401 }));
  await expect(Exercises({ searchParams: Promise.resolve({}) })).rejects.toThrow("Redirect /login");
});

it("sends a catalog failure to the retry boundary", async () => {
  fetcher.mockResolvedValueOnce(new Response(null, { status: 503 }));
  await expect(Exercises({ searchParams: Promise.resolve({}) })).rejects.toThrow(
    "Exercise catalog unavailable",
  );
});

it.each([
  { id: "1", name: "Бег", type: "cardio" },
  { isPersonal: "false", id: "1", name: "Бег", type: "cardio" },
  { isPersonal: false, id: 1, name: "Бег", type: "cardio" },
  { isPersonal: false, id: "1", name: "Бег" },
  { isPersonal: false, id: "1", name: "Бег", type: "other" },
  { isPersonal: false, id: "1", name: "Бег", type: "cardio", muscleGroup: "legs" },
  { isPersonal: false, id: "1", name: "Бег", type: "cardio", muscleGroup: null },
  { isPersonal: false, id: "1", name: "Приседания", type: "strength" },
  { isPersonal: false, id: "1", name: "Приседания", type: "strength", muscleGroup: null },
  { isPersonal: false, id: "1", name: "Приседания", type: "strength", muscleGroup: ["legs"] },
  { isPersonal: false, id: "1", name: "Приседания", type: "strength", muscleGroup: "other" },
  { isPersonal: false, id: "1", name: "Приседания", type: "strength", muscleGroup: "constructor" },
])("rejects malformed entries instead of rendering a partial list: %o", async (entry) => {
  await expect(
    renderCatalog([
      entry,
      { isPersonal: false, id: "2", name: "Подтягивания", type: "strength", muscleGroup: "back" },
    ]),
  ).rejects.toThrow("Invalid exercise catalog");
});

it.each([
  [{ type: "strength", muscleGroup: "chest" }, "Силовые", "Кардио"],
  [{ type: "cardio" }, "Кардио", "Силовые"],
])("omits the empty section when only %o exercises exist", async (exercise, title, absent) => {
  const html = await renderCatalog([
    { isPersonal: false, id: "1", name: "Новое упражнение", ...exercise },
  ]);
  expect(html).toContain(`>${title}</h2>`);
  expect(html).not.toContain(`>${absent}</h2>`);
  expect(html.match(/<ul\b/g)).toHaveLength(1);
});

it("groups exercises by API type and previews only recognized exercise names", async () => {
  const html = await renderCatalog([
    { isPersonal: false, id: "999", name: "Бег", type: "cardio" },
    { isPersonal: false, id: "1", name: "Новое упражнение", type: "strength", muscleGroup: "arms" },
  ]);
  expect(html).toMatch(/Силовые<\/h2>.*Новое упражнение.*Руки.*Кардио<\/h2>.*Бег/s);
  expect(html.match(/<small\b/g)).toHaveLength(1);
  expect(html).toContain("Показать технику упражнения «Бег»");
  expect(html.match(/Показать технику упражнения/g)).toHaveLength(1);
  expect(html).toContain("Создать упражнение");
  expect(html).not.toContain("<dialog");
});

it.each([
  ["chest", "Грудь"],
  ["back", "Спина"],
  ["shoulders", "Плечи"],
  ["arms", "Руки"],
  ["legs", "Ноги"],
  ["glutes", "Ягодицы"],
  ["abs", "Пресс"],
])("renders the Russian label for %s from the API", async (muscleGroup, label) => {
  const html = await renderCatalog([
    { isPersonal: false, id: "1", name: "Упражнение", type: "strength", muscleGroup },
  ]);
  expect(html).toContain(`>${label}</small>`);
});

it("marks personal exercises and never borrows a shared animation by name", async () => {
  const html = await renderCatalog([{ isPersonal: true, id: "42", name: "Бег", type: "cardio" }]);
  expect(html).toContain("Личное");
  expect(html).not.toContain("Показать технику");
  expect(html).toContain("Изменить упражнение «Бег»");
  expect(html).toContain("Удалить упражнение «Бег»");
});

it("offers only selection for personal exercises when opened from a workout", async () => {
  const html = await renderCatalog(
    [{ isPersonal: true, id: "42", name: "Мой бег", type: "cardio" }],
    "workout",
  );
  expect(html).toContain("Добавить в тренировку «Мой бег»");
  expect(html).not.toContain("Изменить упражнение");
  expect(html).not.toContain("Удалить упражнение");
});
