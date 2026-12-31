import { renderToStaticMarkup } from "react-dom/server";
import { cookies } from "next/headers";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SessionSync } from "../../../../features/auth/session-sync";
import { newExerciseBlock } from "../../../../features/workouts/blocks";
import { WorkoutProvider } from "../../../../features/workouts/workout";
import NewWorkout from "./page";

vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/app/workouts/new",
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
    Response.json({ userId: "1", email: "athlete@example.com", name: null, csrfToken }),
  );
  vi.stubGlobal("fetch", fetcher);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  fetcher.mockReset();
});

async function renderWorkout(response: Response) {
  fetcher.mockResolvedValueOnce(response);
  const page = await NewWorkout();
  return renderToStaticMarkup(
    <SessionSync sessionKey={page.props.sessionKey}>
      <WorkoutProvider userId="1" csrfToken={csrfToken} workoutHref="/app/workouts/new">
        {page}
      </WorkoutProvider>
    </SessionSync>,
  );
}

it("only reads the active workout on direct entry", async () => {
  const html = await renderWorkout(new Response(null, { status: 204 }));
  expect(html).toContain("Начать тренировку");
  expect(html).not.toMatch(/(Ввести|Отметить) подход/);
  expect(html).not.toContain('role="progressbar"');
  expect(html).not.toContain("Активная тренировка");
  expect(html).not.toContain("Название тренировки");
  expect(html).not.toContain("Отменить тренировку");
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(fetcher).toHaveBeenLastCalledWith(
    "http://api:8080/api/v1/workouts/active",
    expect.objectContaining({
      headers: { Cookie: "__Host-fitlix_session=ABCDE2" },
      cache: "no-store",
      redirect: "error",
    }),
  );
});

it("offers cancellation below the catalog action for an empty plan", async () => {
  const html = await renderWorkout(
    Response.json({
      id: "1",
      status: "active",
      version: 1,
      date: "2026-03-15",
      name: "",
      notes: "",
      exercises: [],
      startedAt: "2026-03-15T08:30:00Z",
      sourcePlan: { name: "", date: "2026-02-28" },
      planGoals: [],
    }),
  );
  expect(html.match(/Отменить тренировку/g)).toHaveLength(1);
  expect(html).toMatch(/Открыть каталог<.*>Отменить тренировку</);
});

it("renders the original local date and time even across midnight UTC", async () => {
  const html = await renderWorkout(
    Response.json({
      id: "1",
      status: "active",
      exercises: [],
      version: 1,
      name: "",
      notes: "",
      date: "2027-01-01",
      startedAt: "2027-01-01T00:15:00+05:45",
    }),
  );
  expect(html).toContain("Активная тренировка");
  expect(html).not.toContain("По плану");
  expect(html).not.toContain('role="progressbar"');
  expect(html).toContain("1 января 2027");
  expect(html).toContain("00:15");
  expect(html).toContain("Время с начала тренировки");
  expect(html).not.toContain("Начать тренировку");
  expect(html).toContain("Открыть каталог");
  expect(html).not.toMatch(/(Ввести|Отметить) подход/);
  expect(html).not.toContain("Название, дата и заметки");
  expect(html).toContain("Название тренировки");
  expect(html).toContain("Отменить тренировку");
  expect(html).toContain('type="date"');
  expect(html).toContain("Заметки");
});

it("renders an edited workout independently of the original start date", async () => {
  const html = await renderWorkout(
    Response.json({
      id: "1",
      status: "active",
      exercises: [],
      version: 2,
      name: "Спина",
      notes: "Дома\n30 минут",
      date: "2024-02-29",
      startedAt: "2027-01-01T00:15:00+05:45",
    }),
  );
  expect(html).toContain("<h1>Спина</h1>");
  expect(html).toMatch(/<fieldset[^>]*disabled/);
  expect(html).toContain("29 февраля 2024");
  expect(html).toContain('value="2024-02-29"');
  expect(html).not.toContain("00:15");
  expect(html).toContain("Запись задним числом");
  expect(html).toContain("Время заполнения дневника не учитывается.");
  expect(html).not.toContain("Время с начала тренировки");
  expect(html).toContain("Дома\n30 минут");
});

it("redirects if the session expired before loading the workout", async () => {
  await expect(renderWorkout(new Response(null, { status: 401 }))).rejects.toThrow(
    "Redirect /login",
  );
});

it.each([
  new Response(null, { status: 503 }),
  Response.json({ id: "1", status: "active", date: "2027-01-01", startedAt: "bad" }),
])("sends unavailable and invalid responses to the retry boundary", async (response) => {
  await expect(renderWorkout(response)).rejects.toThrow(/workout/);
});

it("renders each occurrence and its independent controls from the saved list", async () => {
  const exercise = {
    id: "1",
    name: "Приседания",
    type: "strength",
    muscleGroup: "legs",
    isBodyweight: true,
    isPersonal: false,
  };
  const html = await renderWorkout(
    Response.json({
      id: "1",
      status: "active",
      version: 2,
      name: "",
      notes: "",
      date: "2026-03-15",
      startedAt: "2026-03-15T08:30:00Z",
      exercises: [
        "10000000-0000-4000-8000-000000000001",
        "10000000-0000-4000-8000-000000000002",
      ].map((id, i) => ({
        id,
        exercise,
        sets: i
          ? []
          : [
              {
                id: "20000000-0000-4000-8000-000000000001",
                weightGrams: 62250,
                reps: null,
                completed: false,
              },
              {
                id: "20000000-0000-4000-8000-000000000002",
                weightGrams: null,
                reps: 12,
                completed: true,
              },
            ],
      })),
    }),
  );
  expect(html.match(/<strong>Приседания<\/strong>/g)).toHaveLength(2);
  expect(html).not.toContain(">План<");
  expect(html).not.toContain("Нет данных для сравнения");
  expect(html).toContain('role="progressbar"');
  expect(html).toContain('aria-valuenow="1"');
  expect(html).toContain('aria-valuemax="2"');
  expect(html).toContain('aria-valuetext="Выполнено 1 из 2 подходов"');
  expect(html).toContain(">1 / 2<");
  expect(html).toContain(">подхода<");
  expect(html).toContain("Название, дата и заметки");
  expect(html).toContain('aria-expanded="false" aria-controls="workout-details"');
  expect(html).toContain("Название тренировки");
  expect(html).toContain("Заметки");
  expect(html).toContain("Отменить тренировку");
  expect(html).not.toContain(">Название, дата и заметки</button>");
  expect(html.match(/>Добавить упражнение<\/a>/g)).toHaveLength(1);
  expect(html).toContain("Ввести подход 1");
  expect(html).toMatch(/data-variant="secondary"[^>]*>Завершить тренировку<\/button>/);
  expect(html).toContain("Изменения сохранены");
  expect(html.match(/>Свой вес<\/span>/g)).toHaveLength(2);
  expect(html.match(/>\+ кг</g)).toHaveLength(1);
  expect(html).toContain('aria-label="Дополнительный вес, кг, подход 1 «Приседания», позиция 1"');
  expect(html.match(/>Дополнительный вес</g)).toHaveLength(1);
  expect(html).toContain("Если занимаетесь без отягощения, оставьте 0 кг.");
  expect(html.match(/>Ноги<\/small>/g)).toHaveLength(2);
  expect(html.match(/aria-label="Действия упражнения/g)).toHaveLength(2);
  expect(html.match(/aria-label="Убрать из тренировки/g)).toHaveLength(2);
  expect(html.match(/Изменить порядок/g)).toHaveLength(2);
  expect(html.match(/aria-label="Добавить подход/g)).toHaveLength(2);
  expect(html.match(/aria-label="Удалить подход/g)).toHaveLength(2);
  expect(html.match(/type="checkbox"/g)).toHaveLength(2);
  expect(html).toContain('aria-label="Выполнен подход 2 «Приседания», позиция 1"');
  expect(html.match(/checked=""/g)).toHaveLength(1);
  expect(html.match(/data-done="true"/g)).toHaveLength(2);
  expect(html).toContain('value="62,25"');
  expect(html).toContain('value="12"');
  expect(html).not.toContain("список очистится");
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]);
  expect(new Set(ids).size).toBe(ids.length);
});

it("keeps goals with the original blocks and sets after a reorder, a deletion and an addition", async () => {
  const first = "10000000-0000-4000-8000-000000000001";
  const second = "10000000-0000-4000-8000-000000000002";
  const setId = "20000000-0000-4000-8000-000000000001";
  const removed = "20000000-0000-4000-8000-000000000002";
  const added = "20000000-0000-4000-8000-000000000003";
  const exercise = {
    id: "1",
    name: "Приседания",
    type: "strength",
    muscleGroup: "legs",
    isBodyweight: true,
    isPersonal: false,
  };
  const blank = { id: setId, weightGrams: null, reps: null, completed: false };
  const html = await renderWorkout(
    Response.json({
      id: "1",
      status: "active",
      version: 3,
      name: "",
      notes: "",
      date: "2026-03-15",
      startedAt: "2026-03-15T08:30:00Z",
      sourcePlan: { name: "Ноги", date: "2026-03-15" },
      planGoals: [
        {
          id: first,
          exerciseId: "1",
          sets: [
            { id: removed, weightGrams: 25000, reps: 6 },
            { id: setId, weightGrams: 1250, reps: null },
          ],
        },
        { id: second, exerciseId: "1", sets: [{ id: setId, weightGrams: 0, reps: 12 }] },
      ],
      exercises: [
        { id: second, exercise, sets: [blank] },
        { id: first, exercise, sets: [blank, { ...blank, id: added }] },
      ],
    }),
  );
  expect(html).toContain("По плану");
  expect(html.match(/Отменить тренировку/g)).toHaveLength(1);
  expect(html).toMatch(/Ввести подход 1<.*>Отменить тренировку</);
  expect(html.match(/>План</g)).toHaveLength(2);
  expect(html).toMatch(/>\+0 × 12<.*>\+1,25 × —<.*>—</);
  expect(html).not.toContain("25 × 6");
  expect(html).not.toMatch(/value="(1,25|12|0)"/);
  expect(html).toContain(">0 / 3<");
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]);
  expect(new Set(ids).size).toBe(ids.length);
});

it("only shows specified cardio goals beside empty results", async () => {
  const planGoals = [
    { durationMinutes: 20, distanceMeters: null },
    { durationMinutes: null, distanceMeters: 3025 },
    { durationMinutes: null, distanceMeters: null },
  ].map((cardio, i) => ({
    id: `10000000-0000-4000-8000-00000000000${i + 1}`,
    exerciseId: "33",
    cardio,
  }));
  const html = await renderWorkout(
    Response.json({
      id: "1",
      status: "active",
      version: 1,
      name: "",
      notes: "",
      date: "2026-03-15",
      startedAt: "2026-03-15T08:30:00Z",
      planGoals,
      exercises: planGoals.map(({ id }) => ({
        id,
        exercise: { id: "33", name: "Бег", type: "cardio", isPersonal: false },
        sets: [],
        cardio: { durationMinutes: null, distanceMeters: null, completed: false },
      })),
    }),
  );
  expect(html.match(/План · [^<]+/g)).toEqual(["План · 20 мин", "План · 3,025 км"]);
  expect(html).not.toMatch(/value="(20|3,025)"/);
  expect(html).not.toContain('role="progressbar"');
});

it("shows editable cardio results, including time-only runs, without adding strength progress", async () => {
  const html = await renderWorkout(
    Response.json({
      id: "1",
      status: "active",
      version: 3,
      name: "",
      notes: "",
      date: "2026-03-15",
      startedAt: "2026-03-15T08:30:00Z",
      exercises: [true, false].map((completed, i) => ({
        id: `10000000-0000-4000-8000-00000000000${i + 1}`,
        exercise: { id: "33", name: "Бег", type: "cardio", isPersonal: false },
        sets: [],
        cardio: { durationMinutes: 20, distanceMeters: completed ? 3025 : null, completed },
      })),
    }),
  );
  expect(html).toContain('aria-label="Время, мин, «Бег», позиция 1"');
  expect(html).toContain('aria-label="Дистанция, км, «Бег», позиция 2"');
  expect(html).toContain('placeholder="По желанию"');
  expect(html).toContain('value="3,025"');
  expect(html).toContain(">Готово<");
  expect(html).toContain("Бег выполнен");
  expect(html).toContain("Отметить бег выполненным");
  expect(html).not.toContain('role="progressbar"');
  expect(html).not.toContain("Добавить подход");
});

it("shows the source of a repeat separately from the local recording date", async () => {
  const html = await renderWorkout(
    Response.json({
      id: "2",
      status: "active",
      version: 1,
      date: "2026-03-15",
      name: "Утро",
      notes: "",
      exercises: [],
      startedAt: "2026-03-15T08:30:00Z",
      sourceWorkout: { id: "1", version: 2, date: "2026-02-28" },
    }),
  );
  expect(html).toContain("15 марта 2026");
  expect(html).toContain("По записи от 28 февраля");
  expect(html).not.toContain("По плану");
});

it.each([false, true])(
  "explains missing history until a result is marked in that block (marked: %s)",
  async (completed) => {
    const press = newExerciseBlock(
      {
        id: "19",
        name: "Жим гантелей лёжа",
        type: "strength",
        muscleGroup: "chest",
        isPersonal: false,
      },
      { repeat: true },
    );
    const run = newExerciseBlock(
      { id: "33", name: "Бег", type: "cardio", isPersonal: false },
      { repeat: true },
    );
    expect(run.sets).toEqual([]);
    press.sets[0] = { ...press.sets[0], reps: 10, completed };
    const html = await renderWorkout(
      Response.json({
        id: "2",
        status: "active",
        version: 1,
        date: "2026-03-15",
        name: "Грудь и кардио",
        notes: "",
        startedAt: "2026-03-15T08:30:00Z",
        sourceWorkout: { id: "1", version: 2, date: "2026-02-28" },
        exercises: [press, run],
      }),
    );
    expect(html).toContain(">Ранее<");
    expect(html.match(/>—</g)).toHaveLength(3);
    expect(html.match(/>Нет данных для сравнения</g)).toHaveLength(completed ? 1 : 2);
    expect(html).toContain(completed ? "Ввести подход 2" : "Отметить подход 1");
  },
);

it("shows matching sets and cardio beside blank inputs, keeping plan goals distinct", async () => {
  const blockId = "10000000-0000-4000-8000-000000000001";
  const run = "10000000-0000-4000-8000-000000000002";
  const first = "20000000-0000-4000-8000-000000000001";
  const second = "20000000-0000-4000-8000-000000000002";
  const html = await renderWorkout(
    Response.json({
      id: "4",
      status: "active",
      version: 1,
      date: "2026-03-15",
      name: "",
      notes: "",
      startedAt: "2026-03-15T08:30:00Z",
      sourcePlan: { name: "Утро", date: "2026-03-15" },
      planGoals: [
        { id: blockId, exerciseId: "1", sets: [{ id: first, weightGrams: 0, reps: 12 }] },
        { id: run, exerciseId: "33", cardio: { durationMinutes: 21, distanceMeters: null } },
      ],
      previousResults: [
        { blockId: run, date: "2026-02-28", cardio: { durationMinutes: 20, distanceMeters: 3225 } },
        { blockId, date: "2026-03-01", sets: [{ id: second, weightGrams: 1250, reps: 9 }] },
      ],
      exercises: [
        {
          id: blockId,
          exercise: {
            id: "1",
            name: "Приседания",
            type: "strength",
            muscleGroup: "legs",
            isBodyweight: true,
            isPersonal: false,
          },
          sets: [first, second].map((id) => ({
            id,
            weightGrams: null,
            reps: null,
            completed: false,
          })),
        },
        {
          id: run,
          exercise: { id: "33", name: "Бег", type: "cardio", isPersonal: false },
          sets: [],
          cardio: { durationMinutes: null, distanceMeters: null, completed: false },
        },
      ],
    }),
  );
  expect(html).toMatch(/>План<.*>\+0 × 12<.*>1 мар<.*>—<.*>План<.*>—<.*>1 мар<.*>\+1,25 × 9</);
  expect(html).toContain("План · 21 мин");
  expect(html).toContain("28 февраля · 20 мин · 3,225 км");
  expect(html.match(/placeholder="0"/g)).toHaveLength(2);
  expect(html).not.toMatch(/value="(1,25|9|20|3,225|12|21)"/);
  expect(html).toContain(">0 / 2<");
});
