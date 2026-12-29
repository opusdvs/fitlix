import { renderToStaticMarkup } from "react-dom/server";
import { cookies } from "next/headers";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SessionSync } from "../../../../features/auth/session-sync";
import EditCompletedPage from "./edit/page";
import CompletedError from "./error";
import CompletedLoading from "./loading";
import CompletedNotFound from "./not-found";
import CompletedWorkoutPage from "./page";
import SummaryPage from "./summary/page";

vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({}),
  redirect: (url: string) => {
    throw new Error("Redirect " + url);
  },
  notFound: () => {
    throw new Error("Not found");
  },
}));

const fetcher = vi.fn();
const id = "9007199254740993";
const summary = {
  id,
  status: "completed",
  name: "Грудь и кардио",
  notes: "",
  date: "2024-02-29",
  version: 4,
  isFirstWorkout: true,
  exercises: [
    {
      position: 1,
      exerciseId: "7",
      name: "Жим штанги лёжа",
      isBodyweight: false,
      sets: [
        { number: 1, weightGrams: 62750, reps: 12 },
        { number: 3, weightGrams: null, reps: 9 },
      ],
    },
    {
      position: 3,
      exerciseId: "33",
      name: "Бег",
      cardio: { durationMinutes: 21, distanceMeters: 3025 },
    },
  ],
};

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

async function render(response: Response, Page = SummaryPage) {
  fetcher.mockResolvedValueOnce(response);
  const page = await Page({ params: Promise.resolve({ id }) });
  return renderToStaticMarkup(<SessionSync sessionKey={page.props.sessionKey}>{page}</SessionSync>);
}

it("shows a read-only calendar record with the full date, results and plain text notes", async () => {
  const html = await render(
    Response.json({ ...summary, notes: "Зал\nЛёгкий бег <после жима>" }),
    CompletedWorkoutPage,
  );
  expect(html).toContain("<h1>Грудь и кардио</h1>");
  expect(html).toContain('dateTime="2024-02-29">29 февраля 2024</time>');
  expect(html).toContain("Завершена");
  expect(html).toContain('href="/app/exercises/7/history"');
  expect(html).toContain('href="/app/exercises/33/history"');
  expect(html).toContain(`href="/app/workouts/${id}/edit"`);
  expect(html).toContain("Повторить тренировку");
  expect(html).toContain("Зал\nЛёгкий бег &lt;после жима&gt;");
  expect(html).toMatch(/<table [^>]*aria-label="Жим штанги лёжа"/);
  expect(html).toContain("62,75");
  expect(html).toMatch(/>3<\/th><td>—<\/td><td>9<\/td>/);
  expect(html).toContain("21 минута");
  expect(html).toContain("3,025 км");
  expect(html).toContain('href="/app/calendar"');
  expect(html).not.toMatch(/Сохранено|Первая запись|Итоги тренировки|<(input|form)\b/);
});

it.each([SummaryPage, CompletedWorkoutPage])(
  "marks personal records under their sets on %s",
  async (Page) => {
    const html = await render(
      Response.json({
        ...summary,
        isFirstWorkout: false,
        exercises: [
          {
            ...summary.exercises[0],
            sets: [
              { number: 1, weightGrams: 82500, reps: 6 },
              { number: 3, weightGrams: null, reps: 12 },
            ],
            comparison: {
              date: "2024-02-25",
              sets: [
                {
                  previous: { number: 1, weightGrams: 77500, reps: 6 },
                  weightGramsDelta: 5000,
                  repsDelta: 0,
                },
              ],
            },
          },
        ],
        personalRecords: {
          "7": {
            weightGrams: {
              previousDate: "2024-02-20",
              previousValue: 80000,
              improvement: { position: 1, number: 1, value: 82500 },
            },
            reps: {
              previousDate: "2024-02-25",
              previousValue: 10,
              improvement: { position: 1, number: 3, value: 12 },
            },
          },
        },
      }),
      Page,
    );
    expect(html).toMatch(
      />1<\/th>.*Рекорд по весу.*80 → 82,5 кг.*>3<\/th>.*Рекорд по повторениям.*10 → 12/,
    );
    expect(html).toContain("Личные рекорды");
    expect(html).toContain("20 февраля");
    if (Page === SummaryPage) expect(html).toContain("+5 кг");
  },
);

it("uses the calendar name fallback and hides blank notes", async () => {
  const html = await render(
    Response.json({ ...summary, notes: " \n ", name: "" }),
    CompletedWorkoutPage,
  );
  expect(html).toContain("<h1>Без названия</h1>");
  expect(html).not.toContain("Заметки");
});

it("keeps a calendar link while the workout loads", () => {
  const html = renderToStaticMarkup(<CompletedLoading />);
  expect(html).toContain('role="status"');
  expect(html).toContain('aria-label="Загрузка тренировки"');
  expect(html).toContain('aria-busy="true"');
  expect(html).toContain('href="/app/calendar"');
});

it("offers retry and the calendar on a temporary failure", async () => {
  await expect(
    render(Response.json({ code: "unavailable" }, { status: 503 }), CompletedWorkoutPage),
  ).rejects.toThrow("Workout summary unavailable");
  const html = renderToStaticMarkup(<CompletedError retry={vi.fn()} />);
  expect(html).toContain('role="alert"');
  expect(html).toContain("Не удалось загрузить тренировку");
  expect(html).toContain("Повторить");
  expect(html).toContain('href="/app/calendar"');
});

it("offers the calendar without retry for a missing or foreign workout", async () => {
  await expect(
    render(Response.json({ code: "workout_not_found" }, { status: 404 }), CompletedWorkoutPage),
  ).rejects.toThrow("Not found");
  const html = renderToStaticMarkup(<CompletedNotFound />);
  expect(html).toContain("Тренировка недоступна");
  expect(html).toContain('href="/app/calendar"');
  expect(html).not.toContain("Повторить");
});

it.each([
  ["summary", SummaryPage],
  ["calendar", CompletedWorkoutPage],
] as const)("shows the saved duration separately from cardio on %s", async (_, Page) => {
  const html = await render(
    Response.json({
      ...summary,
      startedAt: "2024-02-29T18:00:00+03:00",
      durationSeconds: 2700,
    }),
    Page,
  );
  expect(html).toContain("Длительность");
  expect(html).toContain("18:00–18:45");
  expect(html).toContain("45 мин");
  expect(html).toContain("21 минута");
});

it("labels partial volume when one completed set has no weight", async () => {
  const html = await render(
    Response.json({
      ...summary,
      volume: {
        grams: "753000",
        countedSets: 1,
        completedSets: 2,
        skippedSets: 1,
        comparison: {
          date: "2024-02-26",
          grams: "900000",
          countedSets: 1,
          completedSets: 1,
          deltaGrams: null,
        },
      },
      exercises: [
        { ...summary.exercises[0], volumeGramsBySet: { 1: "753000" } },
        summary.exercises[1],
      ],
    }),
  );
  expect(html).toContain("753 кг");
  expect(html).toContain("Неполный объём");
  expect(html).toContain("Учтён 1 из 3 подходов");
  expect(html).not.toContain("−147 кг");
});

it.each([
  ["1000000", 2, 2, "160000", "+160 кг"],
  ["1160250", 2, 2, "-250", "−0,25 кг"],
  ["1160000", 2, 2, "0", "Без изменений"],
  ["0", 2, 2, "1160000", "+1\u00a0160 кг"],
  ["500000", 1, 2, null, "26 февраля вес указан не во всех подходах."],
  [null, 0, 2, null, "26 февраля вы записали только повторы."],
  [null, 0, 0, null, "26 февраля было только кардио."],
] as const)(
  "compares volume against %s grams from %i of %i sets",
  async (previous, countedSets, completedSets, deltaGrams, expected) => {
    const html = await render(
      Response.json({
        ...summary,
        isFirstWorkout: false,
        volume: {
          grams: "1160000",
          countedSets: 2,
          completedSets: 2,
          skippedSets: 1,
          comparison: {
            date: "2024-02-26",
            grams: previous,
            countedSets,
            completedSets,
            deltaGrams,
          },
        },
        exercises: [
          {
            ...summary.exercises[0],
            sets: [
              { number: 1, weightGrams: 60000, reps: 10 },
              { number: 2, weightGrams: 70000, reps: 8 },
            ],
          },
        ],
      }),
    );
    expect(html).toContain("1\u00a0160 кг");
    expect(html).toContain(expected);
    if (deltaGrams === null) expect(html).not.toMatch(/[+−][\d\s,]+ кг/);
  },
);

it("keeps repetitions and the previous total visible when current weights are missing", async () => {
  const html = await render(
    Response.json({
      ...summary,
      isFirstWorkout: false,
      volume: {
        grams: null,
        countedSets: 0,
        completedSets: 1,
        skippedSets: 0,
        comparison: {
          date: "2024-02-26",
          grams: "900000",
          countedSets: 1,
          completedSets: 1,
          deltaGrams: null,
        },
      },
      exercises: [{ ...summary.exercises[0], sets: [{ number: 1, weightGrams: null, reps: 12 }] }],
    }),
  );
  expect(html).toContain("Нет данных о весе");
  expect(html).toContain("26 февраля — 900 кг. Сравнить объём нельзя.");
  expect(html).toContain("1 подход · 12 повторов");
  expect(html).not.toContain("−900 кг");
});

it("reads the completed workout with the owner's cookie and renders only recorded metrics", async () => {
  const html = await render(Response.json(summary));
  expect(fetcher).toHaveBeenLastCalledWith(
    "http://api:8080/api/v1/workouts/" + id + "/summary",
    expect.objectContaining({
      headers: { Cookie: "__Host-fitlix_session=ABCDE2" },
      cache: "no-store",
    }),
  );
  expect(html).toContain("Итоги тренировки");
  expect(html).toContain("Не указана");
  expect(html).toContain("Сохранено");
  expect(html).toContain("Грудь и кардио");
  expect(html).toContain("29 февраля");
  expect(html).toContain("62,75");
  expect(html).toMatch(/>3<\/th><td>—<\/td><td>9<\/td>/);
  expect(html).toContain("21 минута");
  expect(html).toContain("3,025 км");
  expect(html).toContain("При следующем выполнении вы увидите прошлые результаты.");
  expect(html).not.toContain("Что изменилось");
  expect(html).toContain('href="/app/calendar"');
  expect(html).not.toMatch(/<(input|form)\b/);
});

const compared = {
  ...summary,
  date: "2025-12-18",
  exercises: [
    {
      ...summary.exercises[0],
      sets: [
        { number: 1, weightGrams: 60000, reps: 12 },
        { number: 2, weightGrams: 70000, reps: 12 },
        { number: 3, weightGrams: 82750, reps: 7 },
        { number: 5, weightGrams: 90000, reps: 6 },
      ],
      comparison: {
        date: "2025-12-15",
        sets: [
          {
            previous: { number: 1, weightGrams: 60000, reps: 12 },
            weightGramsDelta: 0,
            repsDelta: 0,
          },
          {
            previous: { number: 2, weightGrams: 70000, reps: 10 },
            weightGramsDelta: 0,
            repsDelta: 2,
          },
          {
            previous: { number: 3, weightGrams: 80000, reps: 8 },
            weightGramsDelta: 2750,
            repsDelta: -1,
          },
        ],
      },
    },
    {
      position: 2,
      exerciseId: "33",
      name: "Бег",
      cardio: { durationMinutes: 20, distanceMeters: 3200 },
      comparison: {
        date: "2025-12-15",
        cardio: {
          previous: { durationMinutes: 20, distanceMeters: 3000 },
          durationMinutesDelta: 0,
          distanceMetersDelta: 200,
        },
      },
    },
  ],
};

it("compares only matching sets and shows time and distance as separate rows", async () => {
  const html = await render(Response.json(compared));
  expect(html).toContain("15 дек");
  expect(html).toContain("18 дек");
  expect(html).toContain("Разница");
  expect(html).toContain("Вес в кг × повторения");
  expect(html).toContain("60 × 12");
  expect(html).toContain("70 × 10");
  expect(html).toContain("70 × 12");
  expect(html).toContain("+2 повтора");
  expect(html).toContain("+2,75 кг");
  expect(html).toContain("−1 повтор");
  expect(html).toMatch(/>5<\/th><td>—<\/td><td>90 × 6<\/td><td>—<\/td>/);
  expect(html).toContain("20 мин");
  expect(html).toContain("3 км");
  expect(html).toContain("3,2 км");
  expect(html).toContain("+0,2 км");
  expect(html).toContain("Без изменений");
  expect(html).not.toMatch(/Первая запись|\+0 кг/);
});

it("renders a short comparison and both destinations in the saved summary", async () => {
  const html = await render(Response.json(compared));
  expect(html).toContain("<h2>Что изменилось</h2>");
  expect(html).toContain(
    "При том же весе во втором подходе вы сделали на 2 повтора больше. За 20 минут пробежали на 200 м дальше.",
  );
  expect(html).toContain('href="/app/calendar"');
  expect(html).toContain('href="/app"');
  expect(html).not.toContain("Первая запись");
});

it("keeps per-exercise comparisons out of the calendar record", async () => {
  const html = await render(Response.json(compared), CompletedWorkoutPage);
  expect(html).not.toMatch(/Разница|15 дек|Без изменений|Что изменилось/);
  expect(html).toContain("82,75");
});

it("distinguishes zero extra weight from a missing weight and disambiguates dates", async () => {
  const html = await render(
    Response.json({
      ...summary,
      date: "2025-01-02",
      exercises: [
        {
          position: 1,
          exerciseId: "11",
          name: "Подтягивания",
          isBodyweight: true,
          sets: [
            { number: 2, weightGrams: 0, reps: 6 },
            { number: 3, weightGrams: 1500, reps: 6 },
          ],
          comparison: {
            date: "2024-12-29",
            sets: [
              {
                previous: { number: 2, weightGrams: null, reps: 6 },
                weightGramsDelta: null,
                repsDelta: 0,
              },
              {
                previous: { number: 3, weightGrams: 2500, reps: 6 },
                weightGramsDelta: -1000,
                repsDelta: 0,
              },
            ],
          },
        },
      ],
    }),
  );
  expect(html).toContain("29 дек 2024");
  expect(html).toContain("2 янв 2025");
  expect(html).toContain("Доп. вес в кг × повторения");
  expect(html).toContain("— × 6");
  expect(html).toContain("+0 × 6");
  expect(html).toContain("+1,5 × 6");
  expect(html).toContain("−1 кг");
  expect(html).not.toContain("Без изменений");
});

it.each([null, 1000])(
  "does not compare missing distances against %s meters",
  async (distanceMeters) => {
    const html = await render(
      Response.json({
        ...summary,
        exercises: [
          {
            position: 1,
            exerciseId: "33",
            name: "Бег",
            cardio: { durationMinutes: 21, distanceMeters: null },
            comparison: {
              date: summary.date,
              cardio: {
                previous: { durationMinutes: 24, distanceMeters },
                durationMinutesDelta: -3,
                distanceMetersDelta: null,
              },
            },
          },
        ],
      }),
    );
    expect(html).toContain("Ранее");
    expect(html).toContain("Сейчас");
    expect(html).toContain("−3 мин");
    expect(html).not.toContain("Без изменений");
    if (distanceMeters === null) expect(html).not.toContain("Дистанция");
    else expect(html).toContain("<td>1 км</td><td>—</td><td>—</td>");
  },
);

it("keeps duplicate blocks and zero extra weight, omits missing distance and the first hint on later workouts", async () => {
  const lift = {
    exerciseId: "11",
    name: "Подтягивания",
    isBodyweight: true,
    sets: [{ number: 2, weightGrams: 0, reps: 10 }],
  };
  const html = await render(
    Response.json({
      ...summary,
      name: "  ",
      isFirstWorkout: false,
      exercises: [
        { ...lift, position: 2 },
        { ...lift, position: 5 },
        {
          position: 6,
          exerciseId: "33",
          name: "Бег",
          cardio: { durationMinutes: 22, distanceMeters: null },
        },
      ],
    }),
  );
  expect(html).toContain("Без названия");
  expect(html).toContain("Подтягивания (позиция 2)");
  expect(html).toContain("Подтягивания (позиция 5)");
  expect(html).toContain("Доп. вес, кг");
  expect(html).toContain("<td>0</td>");
  expect(html).toContain("22 минуты");
  expect(html).not.toMatch(/Первая запись|Дистанция|Что изменилось/);
});

it.each([
  [
    "a volume difference based on a partial total",
    Response.json({
      ...summary,
      volume: {
        grams: "753000",
        countedSets: 1,
        completedSets: 2,
        skippedSets: 1,
        comparison: {
          date: "2024-02-26",
          grams: "900000",
          countedSets: 1,
          completedSets: 1,
          deltaGrams: "-147000",
        },
      },
    }),
  ],
  [
    "a comparison with an invalid date",
    Response.json({
      ...compared,
      exercises: [
        {
          ...compared.exercises[0],
          comparison: { ...compared.exercises[0].comparison, date: "2025-02-29" },
        },
      ],
    }),
  ],
  [
    "a comparison for another exercise type",
    Response.json({
      ...compared,
      exercises: [{ ...compared.exercises[0], comparison: compared.exercises[1].comparison }],
    }),
  ],
  [
    "a comparison with an incorrect delta",
    Response.json({
      ...compared,
      exercises: [
        { ...compared.exercises[1], cardio: { durationMinutes: 20, distanceMeters: 3100 } },
      ],
    }),
  ],
  [
    "a comparison with an unmatched set",
    Response.json({
      ...compared,
      exercises: [{ ...compared.exercises[0], sets: [{ number: 5, weightGrams: 90000, reps: 6 }] }],
    }),
  ],
  [
    "a personal record attributed to a skipped set",
    Response.json({
      ...summary,
      personalRecords: {
        "7": {
          reps: {
            previousDate: "2024-02-25",
            previousValue: 10,
            improvement: { position: 1, number: 2, value: 12 },
          },
        },
      },
    }),
  ],
  [
    "an invalid exercise link",
    Response.json({ ...summary, exercises: [{ ...summary.exercises[0], exerciseId: "01" }] }),
  ],
  ["a different workout", Response.json({ ...summary, id: "7" })],
  ["invalid version", Response.json({ ...summary, version: 0 })],
  ["invalid notes", Response.json({ ...summary, notes: null })],
  ["an empty result", Response.json({ ...summary, exercises: [] })],
  [
    "a missing duration",
    Response.json({
      ...summary,
      exercises: [
        {
          position: 1,
          exerciseId: "33",
          name: "Бег",
          cardio: { durationMinutes: null, distanceMeters: 500 },
        },
      ],
    }),
  ],
  [
    "an out-of-range repetition count",
    Response.json({
      ...summary,
      exercises: [
        {
          position: 1,
          exerciseId: "7",
          name: "Жим",
          isBodyweight: false,
          sets: [{ number: 1, weightGrams: null, reps: 2147483648 }],
        },
      ],
    }),
  ],
  ["a proxy error", Response.json({}, { status: 404 })],
  ["an API outage", Response.json({ code: "unavailable" }, { status: 503 })],
] as const)("offers retry for %s instead of displaying a saved record", async (_, response) => {
  await expect(render(response)).rejects.toThrow("Workout summary unavailable");
});

it("treats a missing or foreign workout as not found", async () => {
  await expect(
    render(Response.json({ code: "workout_not_found" }, { status: 404 })),
  ).rejects.toThrow("Not found");
});

it("treats a workout id outside the API range as an invalid link", async () => {
  fetcher.mockResolvedValueOnce(Response.json({ code: "invalid_request" }, { status: 400 }));
  await expect(
    SummaryPage({ params: Promise.resolve({ id: "9223372036854775808" }) }),
  ).rejects.toThrow("Not found");
});

it("redirects an expired session to login", async () => {
  await expect(render(new Response(null, { status: 401 }))).rejects.toThrow("Redirect /login");
});

it("opens a completed workout for explicit editing with separate repeated exercises", async () => {
  const html = await render(
    Response.json({
      ...summary,
      notes: "Зал",
      exercises: [...summary.exercises, { ...summary.exercises[0], position: 4 }],
    }),
    EditCompletedPage,
  );
  expect(html).toContain("Правка записи");
  expect(html).toContain('value="Грудь и кардио"');
  expect(html).toContain('value="2024-02-29"');
  expect(html).toContain("Зал");
  expect(html).toContain("Жим штанги лёжа (позиция 1)");
  expect(html).toContain("Жим штанги лёжа (позиция 4)");
  expect(html).toContain("Сохранить изменения");
  expect(html).toContain("Отменить правки");
  expect(html).not.toContain("переместится");
});
