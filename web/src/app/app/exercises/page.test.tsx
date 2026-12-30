import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { cookies } from "next/headers";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SessionSync } from "../../../features/auth/session-sync";
import { WorkoutProvider } from "../../../features/workouts/workout";
import HistoryPage from "./[id]/history/page";
import ExercisesLayout from "./layout";
import Exercises from "./page";

vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("Not found");
  },
  usePathname: () => "/app/exercises",
  useRouter: () => ({}),
  redirect: (url: string) => {
    throw new Error("Redirect " + url);
  },
}));

const fetcher = vi.fn();
const csrfToken = "a".repeat(43);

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
      csrfToken,
    }),
  );
  vi.stubGlobal("fetch", fetcher);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  fetcher.mockReset();
});

const exercise = { id: "33", name: "Бег", type: "cardio", isPersonal: false };
const pullUps = {
  id: "11",
  name: "Подтягивания",
  type: "strength",
  muscleGroup: "back",
  isPersonal: false,
  isBodyweight: true,
};
const set = { number: 1, weightGrams: 0, reps: 12 };
const lift = { position: 2, sets: [set] };
const run = { position: 4, cardio: { durationMinutes: 21, distanceMeters: null } };
const latest = { id: "9007199254740993", date: "2024-02-29", name: "Утро", results: [run] };

function renderInDiary(sessionKey: string, children: ReactNode) {
  return renderToStaticMarkup(
    <SessionSync sessionKey={sessionKey}>
      <WorkoutProvider userId="1" csrfToken={csrfToken} workoutHref="/app/workouts/new">
        {children}
      </WorkoutProvider>
    </SessionSync>,
  );
}

async function renderHistory(response: Response, id = exercise.id) {
  fetcher.mockResolvedValueOnce(response);
  const page = await HistoryPage({ params: Promise.resolve({ id }) });
  return renderInDiary(page.props.sessionKey, page);
}

it("loads history with the current cookie and links every date to the original workout", async () => {
  const workouts = [
    latest,
    {
      id: "2",
      date: "2024-02-28",
      name: "",
      results: [{ position: 1, cardio: { durationMinutes: 22, distanceMeters: 3025 } }],
    },
  ];
  const html = await renderHistory(Response.json({ exercise, workoutCount: 2, workouts }));
  expect(fetcher).toHaveBeenLastCalledWith(
    "http://api:8080/api/v1/exercises/33/history",
    expect.objectContaining({
      headers: { Cookie: "__Host-fitlix_session=ABCDE2" },
      cache: "no-store",
    }),
  );
  expect(html).toContain("Бег");
  expect(html).toContain("Кардио");
  expect(html).toMatch(
    /29 февраля 2024.*Утро.*\/app\/workouts\/9007199254740993.*28 февраля 2024.*\/app\/workouts\/2/s,
  );
  expect(html).toContain("Без названия");
  expect(html).toContain("21 минута");
  expect(html).toContain("22 минуты");
  expect(html.match(/Дистанция/g)).toHaveLength(1);
  expect(html).toContain("3,025 км");
  expect(html).toContain("Назад к упражнениям");
  expect(html).not.toContain("Начать тренировку");
});

it("keeps repeated blocks and skipped set numbers under one workout link", async () => {
  const results = [
    { ...lift, sets: [set, { number: 3, weightGrams: null, reps: 9 }] },
    { position: 5, sets: [{ number: 1, weightGrams: 1250, reps: 8 }] },
  ];
  const html = await renderHistory(
    Response.json({ exercise: pullUps, workoutCount: 1, workouts: [{ ...latest, results }] }),
    pullUps.id,
  );
  expect(html).toContain("29 февраля 2024");
  expect(html).toContain("Утро");
  expect(html).toContain("3 подхода");
  expect(html).toContain("Доп. вес, кг");
  expect(html).toContain("Позиция 2");
  expect(html).toContain("Позиция 5");
  expect(html).toMatch(/>1<\/th><td>0<\/td><td>12<\/td>/);
  expect(html).toMatch(/>3<\/th><td>—<\/td><td>9<\/td>/);
  expect(html).toMatch(/>1<\/th><td>1,25<\/td><td>8<\/td>/);
  expect(html.match(/href="\/app\/workouts\/9007199254740993"/g)).toHaveLength(1);
});

it.each([
  [1, "1 подход"],
  [5, "5 подходов"],
] as const)("labels %i completed sets", async (count, label) => {
  const sets = Array.from({ length: count }, (_, i) => ({ ...set, number: i + 1 }));
  const html = await renderHistory(
    Response.json({
      exercise: pullUps,
      workoutCount: 1,
      workouts: [{ ...latest, results: [{ position: 1, sets }] }],
    }),
    pullUps.id,
  );
  expect(html).toContain(label);
});

it("renders historical metrics according to the saved block after a personal exercise changes type", async () => {
  const item = {
    id: "42",
    name: "Интервалы",
    type: "strength",
    muscleGroup: "legs",
    isPersonal: true,
  };
  const workouts = [
    { ...latest, results: [lift] },
    { ...latest, id: "77", name: "До изменения" },
  ];
  const html = await renderHistory(
    Response.json({ exercise: item, workoutCount: 2, workouts }),
    item.id,
  );
  expect(html).toMatch(/Вес, кг.*До изменения.*21 минута/s);
  expect(html).not.toContain("Дистанция");
});

it.each([
  { reason: "missing results", results: undefined },
  { reason: "empty results", results: [] },
  { reason: "blocks out of order", results: [lift, { ...lift, position: 1 }] },
  { reason: "duplicate set numbers", results: [{ ...lift, sets: [set, set] }] },
  { reason: "missing reps", results: [{ ...lift, sets: [{ ...set, reps: null }] }] },
  { reason: "both kinds of metrics", results: [{ ...run, sets: [set] }] },
  {
    reason: "zero minutes",
    results: [{ position: 1, cardio: { durationMinutes: 0, distanceMeters: null } }],
  },
])("rejects history with $reason", async ({ results }) => {
  await expect(
    renderHistory(Response.json({ exercise, workoutCount: 1, workouts: [{ ...latest, results }] })),
  ).rejects.toThrow("Exercise history unavailable");
});

it.each([
  { item: exercise, hint: /укажите время и отметьте выполнение/i },
  { item: pullUps, hint: /отметьте хотя бы один выполненный подход/i },
])(
  "explains how to record the first result for $item.name and offers to start",
  async ({ item, hint }) => {
    const html = await renderHistory(
      Response.json({ exercise: item, workoutCount: 0, workouts: [] }),
      item.id,
    );
    expect(html).toContain(item.name);
    expect(html).toContain("Пока нет завершённых тренировок с этим упражнением");
    expect(html).toMatch(hint);
    expect(html).toContain("Результаты появятся здесь после завершения тренировки.");
    expect(html).toContain("Начать тренировку</button>");
    expect(html).toContain("Назад к упражнениям");
    expect(html).not.toMatch(/Открыть тренировку|Сравнить результаты/);
  },
);

it("does not assume a personal exercise in history is still available in the catalog", async () => {
  const item = { ...exercise, id: "42", isPersonal: true, name: "Мой бег" };
  const html = await renderHistory(
    Response.json({ exercise: item, workoutCount: 0, workouts: [] }),
    item.id,
  );
  expect(html).toContain("Мой бег");
  expect(html).not.toContain("Добавьте упражнение в тренировку");
  expect(html).toContain("Начать тренировку</button>");
});

it("does not reveal a foreign personal exercise", async () => {
  await expect(
    renderHistory(Response.json({ code: "exercise_not_found" }, { status: 404 })),
  ).rejects.toThrow("Not found");
});

it.each([
  { exercise: { ...exercise, id: "1" } },
  { workoutCount: 2 },
  { workouts: undefined },
  { workouts: [{ ...latest, date: "2025-02-29" }] },
  { workouts: [{ ...latest, id: "01" }] },
  { workouts: [latest, latest], workoutCount: 2 },
])("rejects malformed or partial history %o", async (changes) => {
  await expect(
    renderHistory(Response.json({ exercise, workoutCount: 1, workouts: [latest], ...changes })),
  ).rejects.toThrow("Exercise history unavailable");
});

async function renderCatalog(
  exercises: unknown[],
  from?: string,
  active?: unknown,
  replacement?: { workout: string; replace: string },
) {
  fetcher.mockResolvedValueOnce(Response.json({ exercises }));
  if (from === "workout")
    fetcher.mockResolvedValueOnce(
      active ? Response.json(active) : new Response(null, { status: 204 }),
    );
  const page = await Exercises({ searchParams: Promise.resolve({ from, ...replacement }) });
  return renderInDiary(page.props.sessionKey, <ExercisesLayout>{page}</ExercisesLayout>);
}

it("rejects a replacement link from the original workout when a repeat reuses the block ID", async () => {
  const blockId = "10000000-0000-4000-8000-000000000001";
  const html = await renderCatalog(
    [exercise, pullUps],
    "workout",
    {
      id: "2",
      status: "active",
      version: 1,
      name: "",
      notes: "",
      date: "2026-03-15",
      startedAt: "2026-03-15T08:30:00Z",
      sourceWorkout: { id: "1", version: 2, date: "2026-02-28" },
      exercises: [
        {
          id: blockId,
          exercise,
          sets: [],
          cardio: { durationMinutes: null, distanceMeters: null, completed: false },
        },
      ],
    },
    { workout: "1", replace: blockId },
  );
  expect(html).toContain("Упражнение недоступно для замены");
  expect(html).not.toContain("Выбрать упражнение");
});

it("renders an empty catalog only for an empty list from the authenticated API", async () => {
  const html = await renderCatalog([]);
  expect(html).toContain("Каталог пока пуст");
  expect(html).not.toContain("Найдено");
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
  { isPersonal: false, id: "1", name: "Бег", type: "cardio", isBodyweight: true },
  {
    isPersonal: false,
    id: "11",
    name: "Подтягивания",
    type: "strength",
    muscleGroup: "back",
    isBodyweight: "false",
  },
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

it("keeps search available but hides the create action until it reaches the header", async () => {
  const html = await renderCatalog([exercise, pullUps]);
  expect(html.match(/<input[^>]*type="search"[^>]*>/)?.[0]).not.toContain("disabled");
  expect(html).toMatch(
    /<button[^>]*hidden[^>]*disabled[^>]*><svg.*?<\/svg>Создать упражнение<\/button>/s,
  );
});

it("groups exercises by API type and previews only recognized exercise names", async () => {
  const html = await renderCatalog([
    { isPersonal: false, id: "999", name: "Бег", type: "cardio" },
    { isPersonal: false, id: "1", name: "Новое упражнение", type: "strength", muscleGroup: "arms" },
  ]);
  expect(html).toMatch(/Силовые<\/h2>.*Новое упражнение.*Руки.*Кардио<\/h2>.*Бег/s);
  expect(html.match(/<small\b/g)).toHaveLength(1);
  expect(html).toContain("Показать технику упражнения «Бег»");
  expect(html).toContain('href="/app/exercises/999/history"');
  expect(html).toContain('href="/app/exercises/1/history"');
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

it.each([undefined, "workout"])(
  "shows bodyweight with the muscle group in the catalog (%s)",
  async (from) => {
    const strength = { type: "strength", muscleGroup: "back", isPersonal: false };
    const html = await renderCatalog(
      [
        { ...strength, id: "11", name: "Подтягивания", isBodyweight: true },
        { ...strength, id: "15", name: "Тяга гантели", isBodyweight: false },
        { ...strength, id: "41", name: "Подтягивания узким хватом", isPersonal: true },
      ],
      from,
    );
    expect(html).toContain(">Свой вес · Спина</small>");
    expect(html.match(/Свой вес/g)).toHaveLength(1);
    expect(html.match(/>Спина<\/small>/g)).toHaveLength(2);
  },
);

it("keeps the original muscle group when an older API omits the bodyweight flag", async () => {
  const html = await renderCatalog([
    { isPersonal: false, id: "11", name: "Подтягивания", type: "strength", muscleGroup: "back" },
  ]);
  expect(html).toContain(">Спина</small>");
  expect(html).not.toContain("Свой вес");
});

it("marks personal exercises and never borrows a shared animation by name", async () => {
  const html = await renderCatalog([{ isPersonal: true, id: "42", name: "Бег", type: "cardio" }]);
  expect(html).toContain("Личное");
  expect(html).not.toContain("Показать технику");
  expect(html).toContain("Изменить упражнение «Бег»");
  expect(html).toContain('href="/app/exercises/42/history"');
  expect(html).not.toContain("Удалить упражнение");
  expect(html).not.toContain("Выбрать упражнение");
  expect(html).not.toContain("Вернуться к записи");
});

it("offers only selection for personal exercises when opened from a workout", async () => {
  const html = await renderCatalog(
    [{ isPersonal: true, id: "42", name: "Мой бег", type: "cardio" }],
    "workout",
  );
  expect(html).toContain("Выбрать упражнение «Мой бег»");
  expect(html).not.toContain("/history");
  expect(html).toContain("Новая тренировка");
  expect(html).toContain("Вернуться к записи");
  expect(html).toMatch(/<button[^>]*disabled[^>]*>Добавить в тренировку<\/button>/);
  expect(html).not.toContain("Вернуться к тренировке");
  expect(html).not.toContain("Изменить упражнение");
  expect(html).not.toContain("Удалить упражнение");
});

it("shows the count on direct picker entry without disabling additional blocks", async () => {
  const exercise = { id: "33", name: "Бег", type: "cardio", isPersonal: false };
  const html = await renderCatalog([exercise], "workout", {
    id: "1",
    status: "active",
    version: 2,
    name: "",
    notes: "",
    date: "2026-03-15",
    startedAt: "2026-03-15T08:30:00Z",
    exercises: ["10000000-0000-4000-8000-000000000001", "10000000-0000-4000-8000-000000000002"].map(
      (id) => ({
        id,
        exercise,
        sets: [],
        cardio: { durationMinutes: null, distanceMeters: null, completed: false },
      }),
    ),
  });
  expect(html).toContain("В тренировке ×2");
  expect(html).toContain("Выбрать упражнение «Бег»");
  expect(html).toContain("Активная тренировка");
  expect(html).toMatch(/<time datetime="2026-03-15">15 мар<\/time>/i);
  expect(html).toContain("Выбрано 0");
  const choice = html.match(/<button[^>]*aria-label="Выбрать упражнение «Бег»"[^>]*>/)?.[0];
  expect(choice).toContain('aria-pressed="false"');
  expect(choice).not.toContain("disabled");
});
