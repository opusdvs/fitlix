import { renderToStaticMarkup } from "react-dom/server";
import { usePathname } from "next/navigation";
import { expect, it, vi } from "vitest";
import { SessionSync } from "../../features/auth/session-sync";
import { CalendarProvider } from "../../features/calendar/calendar";
import { ErrorState } from "../../shared/ui";
import { ActiveWorkoutCard } from "./active-workout-card";
import { MonthOverview, WeekOverview } from "./date-grid";
import { DiaryOverview } from "./diary-overview";
import DiaryError from "./error";
import HistoryError from "./exercises/[id]/history/error";
import HistoryLoading from "./exercises/[id]/history/loading";
import HistoryNotFound from "./exercises/[id]/history/not-found";
import ExercisesError from "./exercises/error";
import ExercisesLayout from "./exercises/layout";
import ExercisesLoading from "./exercises/loading";
import { LastCompletedWorkout, PreviousWorkoutCard } from "./last-completed-workout";
import Loading from "./loading";
import ProfileLoading from "./profile/loading";

vi.mock("next/navigation", () => ({ usePathname: vi.fn() }));
vi.mock("../../shared/ui", { spy: true });

it("announces loading once and hides decorative placeholders", () => {
  const html = renderToStaticMarkup(<Loading />);
  expect(html).toContain('role="status"');
  expect(html).toContain('aria-label="Загрузка"');
  expect(html).toContain('aria-busy="true"');
  expect(html.match(/aria-hidden="true"/g)).toHaveLength(2);
});

it("waits for the local day and overview before showing the first workout prompt", () => {
  const html = renderToStaticMarkup(
    <SessionSync sessionKey="test">
      <DiaryOverview />
    </SessionSync>,
  );
  expect(html.match(/role="status"/g)).toHaveLength(1);
  expect(html).toContain('aria-busy="true"');
  expect(html).not.toMatch(/Первая запись|Начните тренировку|нет тренировок|Повторить/i);
});

it("shows the week without claiming the dates are empty", () => {
  const html = renderToStaticMarkup(<WeekOverview today={new Date(2026, 11, 21)} />);
  expect(html).toContain("<h2>Текущая неделя</h2>");
  expect(html.match(/<time /g)).toHaveLength(7);
  expect(html).not.toMatch(/нет тренировок/i);
  expect(html).toContain("Открыть календарь");
});

it("keeps a workout accessible even before the first exercise", () => {
  const record = {
    id: "1",
    version: 1,
    date: "2024-12-15",
    startedAt: "2024-12-15T18:00:00+03:00",
    name: "",
    exercises: [],
  };
  const html = renderToStaticMarkup(<ActiveWorkoutCard record={record} />);
  expect(html).toContain("Тренировка идёт");
  expect(html).toContain("С 18:00, включая отдых");
  expect(html).toContain("15 дек");
  expect(html).toContain("Активная тренировка");
  expect(html).toContain("Упражнения пока не добавлены");
  expect(html).toContain('href="/app/workouts/new"');
  expect(html).toContain("Продолжить тренировку");
});

it("shows the repeat source and keeps the original positions of repeated exercises", () => {
  const sets = [
    { number: 1, weightGrams: 60000, reps: 12 },
    { number: 2, weightGrams: 70000, reps: 10 },
    { number: 3, weightGrams: 80000, reps: 8 },
  ];
  const squat = {
    name: "Приседания",
    setCount: 3,
    sets,
    durationMinutes: null,
    distanceMeters: null,
  };
  const record = {
    id: "9007199254740993",
    version: 3,
    name: "",
    date: "2024-12-15",
    exercises: [
      { ...squat, position: 1 },
      {
        position: 3,
        name: "Бег",
        setCount: 0,
        sets: [],
        durationMinutes: 20,
        distanceMeters: null,
      },
      { ...squat, position: 4, setCount: 1, sets: sets.slice(0, 1) },
    ],
  };
  const html = renderToStaticMarkup(<LastCompletedWorkout record={record} onRefresh={() => {}} />);
  expect(html).toContain("15 дек");
  expect(html).toContain("Без названия");
  expect(html).toMatch(
    /Приседания \(позиция 1\).*3 подхода.*Бег.*20 мин.*Приседания \(позиция 4\).*1 подход/,
  );
  expect(html).not.toContain("км");
  expect(html).toContain("Повторить тренировку");
  expect(html).toContain('href="/app/workouts/9007199254740993"');
  expect(html).toContain("Подробнее о тренировке");
  const previous = renderToStaticMarkup(<PreviousWorkoutCard record={record} />);
  expect(previous).toContain("15 декабря, воскресенье");
  expect(previous).toContain("3 упражнения");
  expect(previous).toMatch(
    /Приседания \(позиция 1\).*60 × 12 · 70 × 10 · 80 × 8.*Бег.*20 мин.*Приседания \(позиция 4\)/,
  );
  expect(previous).toContain("Открыть запись");
  expect(previous).toContain('href="/app/workouts/9007199254740993"');
  expect(previous).not.toContain("Повторить тренировку");
});

it("shows both kinds of marks and counts every record on the same day", () => {
  const day = { date: "2026-12-21", completedCount: 2, plannedCount: 1 };
  const week = { completedCount: 2, plannedCount: 1, days: [day] };
  const html = renderToStaticMarkup(
    <WeekOverview today={new Date(2026, 11, 21)} overview={{ week, lastCompletedId: "7" }} />,
  );
  expect(html).toContain("<h2>2 занятия · 1 план</h2>");
  expect(html).toContain('aria-label="21 декабря, понедельник, завершено 2 занятия, 1 план"');
  expect(html).toContain('aria-label="22 декабря, вторник, нет тренировок"');
  expect(html.match(/data-marked="true"/g)).toHaveLength(1);
  expect(html.match(/data-planned="true"/g)).toHaveLength(1);
  expect(html).toContain('aria-current="date"');
  expect(html).not.toContain("<button");
});

it.each([
  [null, "Нет тренировок"],
  ["7", "На этой неделе нет тренировок"],
] as const)("describes an empty week with last completion %s", (lastCompletedId, title) => {
  const week = { completedCount: 0, plannedCount: 0, days: [] };
  const html = renderToStaticMarkup(
    <WeekOverview today={new Date(2026, 11, 21)} overview={{ week, lastCompletedId }} />,
  );
  expect(html).toContain(`<h2>${title}</h2>`);
  expect(html).not.toMatch(/data-(marked|planned)="true"/);
});

it("shows both calendar placeholders until the local date is known", () => {
  const html = renderToStaticMarkup(
    <SessionSync sessionKey="test">
      <MonthOverview csrfToken="test" />
    </SessionSync>,
  );
  expect(html.match(/role="status"/g)).toHaveLength(1);
  expect(html).toContain('aria-label="Загрузка календаря"');
  expect(html).toContain('aria-busy="true"');
  expect(html.match(/aria-hidden="true"/g)).toHaveLength(2);
  expect(html).not.toMatch(/<button|<a |нет тренировок|нет записей/i);
});

it("keeps the dates available while loading the month total and selected day", () => {
  const html = renderToStaticMarkup(
    <SessionSync sessionKey="test">
      <CalendarProvider today={new Date(2026, 11, 21)}>
        <MonthOverview csrfToken="test" />
      </CalendarProvider>
    </SessionSync>,
  );
  expect(html).toContain("Декабрь 2026");
  expect(html).toContain('aria-pressed="true"');
  expect(html).toContain('aria-label="Следующий месяц"');
  expect(html.match(/role="status"/g)).toHaveLength(1);
  expect(html).toContain('aria-label="Загрузка календаря"');
  expect(html).toContain('aria-busy="true"');
  expect(html).not.toMatch(/нет тренировок|нет записей|Начать тренировку|Загружаем тренировки/i);
});

it("announces profile loading once and shows only decorative field placeholders", () => {
  const html = renderToStaticMarkup(<ProfileLoading />);
  expect(html.match(/role="status"/g)).toHaveLength(1);
  expect(html).toContain('aria-label="Загрузка профиля"');
  expect(html).toContain('aria-busy="true"');
  expect(html.match(/aria-hidden="true"/g)).toHaveLength(2);
  expect(html).not.toMatch(/<(input|button|form)\b/);
});

it("keeps exercise filters available while loading without announcing empty results", () => {
  const html = renderToStaticMarkup(
    <ExercisesLayout>
      <ExercisesLoading />
    </ExercisesLayout>,
  );
  expect(html).toContain('aria-label="Поиск по названию"');
  expect(html).toContain('aria-label="Тип упражнения"');
  expect(html).toContain('aria-label="Группа мышц"');
  expect(html).toContain("Только мои");
  expect(html).not.toContain("disabled");
  expect(html.match(/role="status"/g)).toHaveLength(1);
  expect(html).toContain('aria-label="Загрузка упражнений"');
  expect(html).toContain('aria-busy="true"');
  expect(html).toContain('aria-hidden="true"');
  expect(html).not.toMatch(/Найдено|Ничего не найдено|Каталог пока пуст/);
});

it("offers a retry below the exercise filters when the catalog fails", () => {
  const retry = vi.fn();
  const html = renderToStaticMarkup(
    <ExercisesLayout>
      <ExercisesError retry={retry} />
    </ExercisesLayout>,
  );
  expect(html).toContain('type="search"');
  expect(html).toContain("Только мои");
  expect(html).toContain('role="alert"');
  expect(html).toContain("Не удалось загрузить упражнения");
  expect(html).toContain("Повторить</button>");
  expect(html).not.toMatch(/disabled|Найдено|Ничего не найдено|Каталог пока пуст/);
  expect(retry).not.toHaveBeenCalled();
});

const backToExercises = /<a [^>]*href="\/app\/exercises"[^>]*>Назад к упражнениям<\/a>/;

it("keeps the catalog link available while announcing history loading once", () => {
  vi.mocked(usePathname).mockReturnValue("/app/exercises/33/history");
  const html = renderToStaticMarkup(
    <ExercisesLayout>
      <HistoryLoading />
    </ExercisesLayout>,
  );
  expect(html.match(/role="status"/g)).toHaveLength(1);
  expect(html).toContain('aria-label="Загрузка истории упражнения"');
  expect(html).toContain('aria-busy="true"');
  expect(html).toContain('aria-hidden="true"');
  expect(html).not.toMatch(/type="search"|Пока нет|Начать тренировку|Повторить/);
  expect(html).toMatch(backToExercises);
});

it("offers retry and a way back to the catalog when history fails", () => {
  const retry = vi.fn();
  const html = renderToStaticMarkup(<HistoryError retry={retry} />);
  expect(html).toContain('role="alert"');
  expect(html).toContain("Не удалось загрузить историю упражнения");
  expect(html).toContain("Повторить</button>");
  expect(html).toMatch(backToExercises);
  expect(html).not.toMatch(/disabled|Пока нет|Начать тренировку/);
  expect(retry).not.toHaveBeenCalled();
});

it("offers only a return to the catalog for an unavailable exercise", () => {
  const html = renderToStaticMarkup(<HistoryNotFound />);
  expect(html).toContain("Упражнение недоступно");
  expect(html).toMatch(backToExercises);
  expect(html).not.toMatch(/Повторить|Пока нет|Начать тренировку/);
});

it.each([
  ["/app", "дневник"],
  ["/app/exercises/33/history", "историю упражнения"],
  ["/app/calendar", "календарь"],
  ["/app/exercises", "упражнения"],
  ["/app/workouts/new", "тренировку"],
  ["/app/workouts/plans/new", "план тренировки"],
  ["/app/workouts/plans/42/edit", "план тренировки"],
  ["/app/profile", "профиль"],
])("provides the route retry action and a specific error on %s", (path, subject) => {
  vi.mocked(usePathname).mockReturnValue(path);
  const retry = vi.fn();
  const html = renderToStaticMarkup(<DiaryError retry={retry} />);
  expect(html).toContain('role="alert"');
  expect(html).toContain(`Не удалось загрузить ${subject}`);
  expect(html).toContain("Повторить</button>");
  if (path === "/app/workouts/plans/new") {
    expect(html).toMatch(/<a [^>]*href="\/app\/calendar"[^>]*>Назад<\/a>/);
  }
  if (path === "/app/profile") {
    expect(html).toMatch(/<a [^>]*href="\/app"[^>]*>На главную<\/a>/);
  } else {
    expect(html).not.toContain("На главную");
    expect(vi.mocked(ErrorState).mock.lastCall?.[0].onRetry).toBe(retry);
  }
  expect(retry).not.toHaveBeenCalled();
});
