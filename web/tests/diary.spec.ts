import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { testAccount, testOptions } from "./auth";
import { collapseAndResumeBackdatedWorkout } from "./completion";
import { addExercise, chooseGroup, editFilters, expectGroup, usesFilterSheet } from "./picker";
import { planTests } from "./plans";
import { createPlan, planStartTests } from "./plan-start";

const strengthCount = 65;
const catalogSize = strengthCount + 8; // Eight cardio exercises.

const routes = [
  ["/app", "Мой дневник", "Начните тренировку"],
  ["/app/calendar", "Календарь", "Нет тренировок"],
  ["/app/profile", "Профиль", "Личные данные"],
  ["/app/workouts/new", "Новая тренировка", "Пока нет упражнений"],
  ["/app/exercises", "Упражнения", "Бег"],
];

test.use({ ...testOptions, timezoneId: "Europe/Moscow" });
let account: Awaited<ReturnType<typeof testAccount>>;
test.beforeAll(async ({ browser }) => {
  account = await testAccount(browser);
});
test.beforeEach(async ({ context }) => context.addCookies(account.cookies));

test("recent exercises share the picker selection and are added once in tap order", async ({
  page,
}) => {
  const recent = page.getByRole("list", { name: "Недавние" });
  const picker = "/app/exercises?from=workout";
  await page.goto(picker);
  await expect(page.getByRole("list", { name: "Кардио" })).toBeVisible();
  await expect(recent).toHaveCount(0);
  const newer = await completedWorkout(page, "2024-12-16", "Грудь и кардио", "");
  const older = await completedWorkout(page, "2024-12-14", "Ноги и кардио", "", {
    exerciseId: "1",
    weightGrams: 0,
  });
  await page.goto("/app/exercises");
  await expect(recent).toHaveCount(0);
  for (const plan of [true, false]) {
    const width = plan ? 320 : 1280;
    await page.setViewportSize({ width, height: 800 });
    if (plan) {
      await page.goto("/app/workouts/plans/new?date=2096-08-26");
      await page.getByRole("button", { name: "Добавить упражнение" }).click();
    } else {
      await page.goto(picker);
    }
    await expect(recent.locator("strong")).toHaveText(["Жим штанги лёжа", "Бег", "Приседания"]);
    await expect(recent.locator("time")).toHaveText(["16 дек", "16 дек", "14 дек"]);
    await expect(recent.locator("button svg:visible")).toHaveCount(3);
    if (plan) {
      const choices = page.getByRole("button", { name: /^Выбрать упражнение «/ });
      await expect(choices).toHaveCount(catalogSize);
      await expect(choices.locator("svg:visible")).toHaveCount(catalogSize);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await recent.getByRole("button", { name: /Приседания/ }).click();
    await recent.getByRole("button", { name: /Бег/ }).click();
    const search = page.getByLabel("Поиск по названию");
    await search.fill("бег");
    await expect(recent).toHaveCount(0);
    const run = page.getByRole("button", { name: "Выбрать упражнение «Бег»" });
    await expect(run).toHaveAttribute("aria-pressed", "true");
    await run.click();
    await search.clear();
    await expect(recent.getByRole("button", { name: /Бег/ })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await recent.getByRole("button", { name: /Бег/ }).click();
    await expect(page.getByText("Выбрано 2")).toBeVisible();
    await page
      .getByRole("button", {
        name: plan ? "Добавить в план" : "Добавить в тренировку",
        exact: true,
      })
      .click();
    await expect(
      page.getByRole("list", { name: "Упражнения" }).locator(plan ? "h2" : "strong"),
    ).toHaveText(["Приседания", "Бег"]);
    if (plan) {
      await page.getByRole("button", { name: "Добавить ещё" }).click();
      await expect(recent.getByRole("button", { name: /Бег/ })).toHaveAccessibleDescription(
        "16 дек В плане ×1",
      );
    }
  }
  await deleteCompletedWorkouts(page, [newer, older].map(summaryApiPath));
});

for (const width of [320, 390, 768, 1024, 1440]) {
  test(`direct links and navigation at ${width}px`, async ({ page }) => {
    const height = width === 320 ? 568 : width === 1440 ? 900 : 844;
    const mobile = width < 1024;
    await page.setViewportSize({ width, height });
    const nav = page.getByRole("navigation", { name: "Основная навигация" });

    for (const [path, title, content] of routes) {
      const response = await page.goto(path);
      await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();
      await expect(page.getByRole("main").getByText(content, { exact: true })).toBeVisible();
      if (path === "/app/workouts/new") {
        if (!mobile)
          await expect(nav.getByRole("link", { name: "Новая тренировка" })).toHaveAttribute(
            "aria-current",
            "page",
          );
        await expect(
          page.getByRole("main").getByRole("button", { name: "Начать тренировку" }),
        ).toBeVisible();
        await expect(page.locator("header span").filter({ hasText: /\d/ })).toBeVisible();
      }
      if (path === "/app/exercises") {
        const catalog = page.getByRole("main");
        await expect(catalog.getByRole("heading", { level: 2 })).toHaveText(["Силовые", "Кардио"]);
        const strength = catalog.getByRole("list", { name: "Силовые" }).getByRole("listitem");
        const cardio = catalog.getByRole("list", { name: "Кардио" }).getByRole("listitem");
        await expect(strength).toHaveCount(strengthCount);
        await expect(cardio.locator("strong")).toHaveText([
          "Бег",
          "Велотренажёр",
          "Гребной тренажёр",
          "Езда на велосипеде",
          "Плавание",
          "Прыжки со скакалкой",
          "Ходьба",
          "Эллиптический тренажёр",
        ]);
        await expect(catalog.getByRole("button", { name: /^Показать технику/ })).toHaveCount(
          catalogSize,
        );
        await expect(strength.locator("small")).toHaveCount(strengthCount);
        await expect(strength.getByText(/^Свой вес · /)).toHaveCount(15);
        await expect(
          strength.getByRole("button", { name: "Показать технику упражнения «Подтягивания»" }),
        ).toHaveAccessibleDescription("Свой вес · Спина");
        await expect(cardio.locator("small")).toHaveCount(0);
        const benchPress = strength.getByRole("button", {
          name: "Показать технику упражнения «Жим штанги лёжа»",
        });
        await expect(benchPress.getByText("Грудь", { exact: true })).toBeVisible();
        await expect(benchPress).toHaveAccessibleDescription("Грудь");
        const strengthNames = await strength.locator("strong").allTextContents();
        expect(strengthNames).toEqual(strengthNames.toSorted((a, b) => a.localeCompare(b, "ru")));
        expect(strengthNames).toContain("Жим штанги лёжа");
        const names = [...strengthNames, ...(await cardio.locator("strong").allTextContents())];
        await expect(catalog.getByRole("link", { name: /^История упражнения/ })).toHaveCount(
          catalogSize,
        );
        expect(new Set(names).size).toBe(catalogSize);
        const html = await response!.text();
        for (const name of names) expect(html).toContain(name);
      }
      await page.evaluate(() => document.fonts.ready);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      const links = page.getByRole("link");
      const heights = await links.evaluateAll((items) =>
        items.map((item) => item.getBoundingClientRect().height),
      );
      expect(Math.min(...heights)).toBeGreaterThanOrEqual(44);

      if (mobile && (path === "/app/workouts/new" || path === "/app/exercises")) {
        await expect(nav).toHaveCount(0);
        continue;
      }

      await expect(page.locator('a[aria-current="page"]:visible')).toHaveAttribute("href", path);
      if (mobile) {
        await expect(nav.locator("a, button")).toHaveText(["Главная", "Начать", "Календарь"]);
        const colors = await nav.getByRole("button", { name: "Начать" }).evaluate((button) => {
          const style = getComputedStyle(button);
          return [style.color, style.backgroundColor];
        });
        expect(colors[0]).not.toBe(colors[1]);
        await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
        const bottom = await nav.boundingBox();
        expect(bottom!.y + bottom!.height).toBe(height);
        const main = await page.getByRole("main").boundingBox();
        expect(main!.y + main!.height).toBeLessThanOrEqual(bottom!.y);
      } else {
        expect((await nav.boundingBox())!.width).toBe(264);
        await expect(nav.getByRole("link", { name: "Упражнения" })).toBeVisible();
      }
    }
  });
}

test("navigation resumes the first workout without starting again", async ({ page }) => {
  await page.goto("/app");
  await expect(page.getByText("Первая запись")).toBeVisible();
  const nav = page.getByRole("navigation");
  const starts: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().endsWith("/api/v1/workouts"))
      starts.push(request.url());
  });
  await nav.getByRole("button", { name: "Начать тренировку" }).click();
  const current = nav.getByRole("link", { name: "Идёт тренировка" });
  await expect(current).toHaveAttribute("aria-current", "page");
  const notes = page.getByLabel("Заметки", { exact: true });
  await notes.fill("Разминка");
  await notes.blur();
  await expect(page.getByText("Изменения сохранены")).toBeVisible();
  const workout = await (await page.request.get(activeWorkout)).json();
  await page.getByRole("link", { name: "Свернуть" }).click();
  const resume = nav.getByRole("link", { name: "Продолжить", exact: true });
  for (const width of [320, 390, 1024, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(resume).toHaveAttribute("href", "/app/workouts/new");
    await expect(resume).toBeInViewport({ ratio: 1 });
    await expect(nav.getByRole("button", { name: /^Начать/ })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
  await resume.press("Enter");
  await expect(current).toHaveAttribute("aria-current", "page");
  await expect(notes).toHaveValue("Разминка");
  await expect(page.locator("header time")).toHaveAttribute("datetime", workout.startedAt);
  expect(await (await page.request.get(activeWorkout)).json()).toEqual(workout);
  expect(starts).toHaveLength(1);
  await page.getByRole("button", { name: "Отменить тренировку" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Отменить тренировку" }).click();
  await expect(page.getByText("Первая запись")).toBeVisible();
});

const overviewURL = (url: URL) => url.pathname === "/api/v1/workouts/overview";

test("the diary waits for the overview and retries without reloading the page", async ({
  page,
}) => {
  const pending = Promise.withResolvers<void>();
  const retry = Promise.withResolvers<void>();
  let requests = 0;
  await page.route(overviewURL, async (route) => {
    requests++;
    if (requests === 1) {
      await pending.promise;
      return route.fulfill({ status: 503, json: { code: "unavailable" } });
    }
    await retry.promise;
    return route.continue();
  });
  const main = page.getByRole("main");
  const loading = main.getByRole("status", { name: "Загрузка" });
  const first = main.getByText("Первая запись");
  const error = main.getByRole("alert");
  const week = main.getByRole("region", { name: "Текущая неделя" });
  await page.goto("/app");
  const opened = await page.evaluate(() => performance.timeOrigin);
  await expect(loading).toHaveAttribute("aria-busy", "true");
  await expect(first).toHaveCount(0);
  pending.resolve();
  await expect(error).toContainText("Не удалось загрузить дневник");
  await expect(first).toHaveCount(0);
  await expect(week.getByRole("heading")).toHaveText("Текущая неделя");
  await expect(week.getByLabel(/нет тренировок/)).toHaveCount(0);
  await error.getByRole("button", { name: "Повторить" }).click();
  await expect(loading).toBeVisible();
  await expect(error).toHaveCount(0);
  retry.resolve();
  await expect(first).toBeVisible();
  await expect(week.getByRole("heading")).toHaveText("Нет тренировок");
  expect(requests).toBe(2);
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(opened);
});

test("the diary rechecks the session after an unauthorized overview", async ({ page, context }) => {
  await page.route(overviewURL, async (route) => {
    await context.clearCookies();
    await route.continue();
  });
  await page.goto("/app");
  await expect(page).toHaveURL("/login");
});

for (const width of [390, 1440]) {
  test(`the diary follows the local day, plans and older history at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.clock.install({ time: new Date("2096-02-28T20:59:00Z") });
    const plan = await createPlan(page, "2096-02-29", "Дневной план");
    const main = page.getByRole("main");
    const first = main.getByText("Первая запись");
    const week = main.getByRole("region", { name: "Текущая неделя" });
    const total = week.getByRole("heading");
    await page.goto("/app");
    await expect(first).toBeVisible();
    await expect(total).toHaveText("1 план");
    await expect(week.locator('time[data-planned="true"]')).toHaveText(["29"]);
    await expect(week.locator('time[data-marked="true"]')).toHaveCount(0);
    await page.clock.fastForward(61_000);
    await expect(main.getByRole("heading", { name: "Тренировка на сегодня" })).toBeVisible();
    await expect(first).toHaveCount(0);
    const card = main.getByRole("region", { name: "Тренировка на сегодня" });
    await expect(card.getByRole("time")).toHaveAttribute("datetime", "2096-02-29");
    await expect(card.getByText("Дневной план")).toBeVisible();
    await expect(card.getByRole("combobox")).toHaveCount(0);
    await expect(card.getByRole("listitem")).toHaveText([
      /Жим штанги лёжа\s*3 подхода/,
      /Бег\s*20 мин · 3 км/,
    ]);
    await expect(card.getByRole("button", { name: "Начать по плану" })).toBeVisible();
    await main.getByRole("link", { name: "Открыть календарь" }).click();
    await expect(page).toHaveURL("/app/calendar");
    await expect(main.getByText("Дневной план", { exact: true })).toBeVisible();
    const record = await completedWorkout(page, "2020-02-29", "Прошлая тренировка", "");
    await page.getByRole("link", { name: "Главная" }).click();
    await expect(card.getByText("Дневной план")).toBeVisible();
    const open = main.getByRole("link", { name: "Подробнее о тренировке" });
    await expect(open).toHaveCount(0);
    await page.clock.fastForward(86_400_000);
    await expect(open).toHaveAttribute("href", record);
    await expect(main.getByRole("heading", { name: "Последняя тренировка" })).toBeVisible();
    await expect(total).toHaveText("1 план");
    await expect(week.locator('time[aria-current="date"]')).toHaveAttribute(
      "datetime",
      "2096-03-01",
    );
    await page.clock.fastForward(4 * 86_400_000);
    await expect(total).toHaveText("На этой неделе нет тренировок");
    await expect(week.locator('time[data-planned="true"]')).toHaveCount(0);
    await expect(first).toHaveCount(0);
    await open.click();
    await expect(page).toHaveURL(record);
    await expect(main.getByText("Прошлая тренировка", { exact: true })).toBeVisible();
    await deleteCompletedWorkouts(page, [summaryApiPath(record)]);
    await page.goto("/app");
    await expect(first).toBeVisible();
    await expect(total).toHaveText("Нет тренировок");
    expect(
      (await page.request.delete(plan.path + "?version=1", { headers: plan.headers })).status(),
    ).toBe(204);
  });
}

test("the diary shows results in one request and repeats only after confirmation", async ({
  page,
}) => {
  const record = await completedWorkout(page, "2024-12-15", "Грудь и кардио", "Старая заметка");
  const api = record.replace("/app/", "/api/v1/");
  const requests: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/api/v1/workouts")) requests.push(path);
  });
  await page.goto("/app");
  const card = page.getByRole("region", { name: "Последняя тренировка" });
  const repeat = card.getByRole("button", { name: "Повторить тренировку" });
  const week = page.getByRole("region", { name: "Текущая неделя" });
  await expect(card.getByRole("heading", { name: "Грудь и кардио" })).toBeVisible();
  await expect(card.getByRole("time")).toHaveAttribute("datetime", "2024-12-15");
  await expect(card.getByRole("time")).toHaveText("15 дек");
  await expect(card.getByRole("listitem")).toHaveText([
    /Жим штанги лёжа\s*1 подход/,
    /Бег\s*20 мин · 3 км/,
  ]);
  await expect(page.getByRole("link", { name: "Подробнее о тренировке" })).toHaveAttribute(
    "href",
    record,
  );
  for (const width of [320, 390, 1024, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    const calendar = (await week.boundingBox())!;
    const box = (await card.boundingBox())!;
    if (width < 1024) expect(box.y).toBeGreaterThan(calendar.y + calendar.height);
    else expect(box.x).toBeGreaterThan(calendar.x + calendar.width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
  const dialog = page.getByRole("dialog", { name: "Повторить тренировку?" });
  await repeat.press("Enter");
  await expect(dialog).toContainText("«Грудь и кардио» от 15 декабря 2024");
  await page.keyboard.press("Escape");
  await expect(repeat).toBeFocused();
  expect(requests).toEqual(["/api/v1/workouts/overview"]);
  await repeat.click();
  await dialog.getByRole("button", { name: "Начать сегодня" }).dblclick();
  await expect(page).toHaveURL("/app/workouts/new");
  await expect(page.getByText("По записи от 15 декабря")).toBeVisible();
  expect(requests.filter((path) => path.endsWith("/repeat"))).toEqual([api + "/repeat"]);
  const active = await (await page.request.get(activeWorkout)).json();
  expect(active.notes).toBe("");
  expect(active.sourceWorkout.id).toBe(record.split("/").at(-1));
  expect(active.exercises[0].sets[0]).toMatchObject({
    weightGrams: null,
    reps: null,
    completed: false,
  });
  await cancelRepeat(page, 1440);
  await expect(repeat).toBeVisible();
  await deleteCompletedWorkouts(page, [api + "/summary"]);
});

test("the diary shows saved progress and keeps the previous results beside it on desktop", async ({
  page,
}) => {
  const { source, main } = await startRepeat(page, 1440);
  const { id, date } = await (await page.request.get(activeWorkout)).json();
  const exercises = `/api/v1/workouts/${id}/exercises`;
  const reps = main.getByLabel(/^Повторения, подход 1/);
  await reps.fill("12");
  await reps.blur();
  await expect(main.getByText("Изменения сохранены")).toBeVisible();
  const pending = Promise.withResolvers<void>();
  await page.route(
    "**" + exercises,
    async (route) => {
      await pending.promise;
      await route.continue();
    },
    { times: 1 },
  );
  const card = main.getByRole("region", { name: "Тренировка идёт" });
  const week = main.getByRole("region", { name: "Текущая неделя" });
  const previous = main.getByRole("region", { name: "Последняя тренировка" });
  const resume = card.getByRole("link", { name: "Продолжить тренировку" });
  const collapse = main.getByRole("link", { name: "Свернуть" });
  const reads: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/api/v1/workouts") && request.method() === "GET") reads.push(path);
  });
  try {
    await main.getByRole("checkbox").check();
    await collapse.click();
    await expect(card.getByRole("heading", { name: "Грудь и кардио" })).toBeVisible();
    await expect(card.getByRole("time")).toHaveAttribute("datetime", date);
    await expect(card.getByRole("listitem")).toHaveText([
      /Жим штанги лёжа\s*0 из 1/,
      /Бег\s*Впереди/,
    ]);
  } finally {
    pending.resolve();
  }
  await expect(card.getByText("1 из 1")).toBeVisible();
  await expect(previous.getByRole("listitem")).toHaveText([
    /Жим штанги лёжа\s*62,75 × 12/,
    /Бег\s*20 мин · 3 км/,
  ]);
  const open = previous.getByRole("link", { name: "Открыть запись" });
  await expect(open).toHaveAttribute(
    "href",
    source.replace("/api/v1/", "/app/").replace("/summary", ""),
  );
  await expect(main.getByRole("button", { name: "Повторить тренировку" })).toHaveCount(0);
  for (const width of [320, 390, 1023, 1024, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    const calendar = (await week.boundingBox())!;
    const box = (await card.boundingBox())!;
    if (width < 1024) {
      await expect(previous).toBeHidden();
      expect(box.y).toBeGreaterThan(calendar.y + calendar.height);
    } else {
      await expect(open).toBeVisible();
      const history = (await previous.boundingBox())!;
      expect(history.y).toBeGreaterThan(calendar.y + calendar.height);
      expect(history.x).toBe(calendar.x);
      expect(box.x).toBeGreaterThan(calendar.x + calendar.width);
      expect(box.y).toBe(calendar.y);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
  expect(reads).toEqual(["/api/v1/workouts/overview"]);
  await resume.press("Enter");
  await expect(main.getByRole("checkbox")).toBeChecked();
  await page.route("**" + exercises, (route) => route.abort(), { times: 1 });
  await main.getByRole("checkbox").uncheck();
  await expect(main.getByRole("alert")).toContainText("Правки сохранены на устройстве");
  await collapse.click();
  await expect(card.getByText("1 из 1")).toBeVisible();
  await resume.click();
  await expect(main.getByRole("checkbox")).not.toBeChecked();
  await main.getByRole("button", { name: "Повторить", exact: true }).click();
  await expect(main.getByText("Изменения сохранены")).toBeVisible();
  await cancelRepeat(page, 1440);
  await expect(main.getByRole("button", { name: "Повторить тренировку" })).toBeVisible();
  await deleteCompletedWorkouts(page, [source]);
});

test("refreshes the diary after a repeat source changes or disappears", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 320, height: 700 });
  const record = await completedWorkout(page, "2024-12-15", "Вечер", "");
  const name = "Ш".repeat(100);
  await page.goto("/app");
  const repeat = page.getByRole("button", { name: "Повторить тренировку" });
  const dialog = page.getByRole("dialog");
  const confirm = dialog.getByRole("button", { name: "Начать сегодня" });
  await repeat.click();
  const other = await context.newPage();
  await other.goto(record + "/edit");
  await other.getByRole("textbox", { name: "Название", exact: true }).fill(name);
  await other.getByRole("button", { name: "Сохранить изменения" }).click();
  await expect(other).toHaveURL(record);
  await confirm.click();
  await expect(dialog.getByRole("alert")).toContainText("Запись изменилась");
  await dialog.getByRole("button", { name: "Обновить дневник" }).click();
  await expect(page.getByRole("heading", { name })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await repeat.click();
  await deleteCompletedWorkouts(other, [summaryApiPath(record)]);
  await confirm.click();
  await expect(dialog.getByRole("alert")).toContainText("Тренировка больше недоступна");
  await dialog.getByRole("button", { name: "Закрыть" }).click();
  await expect(page.getByText("Первая запись")).toBeVisible();
  await expectNoActiveWorkout(page);
});

test("keeps the active workout accessible when the diary refresh after a repeat conflict fails", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const record = await completedWorkout(page, "2024-12-15", "Утро", "");
  await page.goto("/app");
  await page.getByRole("button", { name: "Повторить тренировку" }).click();
  const { csrfToken } = await (await page.request.get("/api/v1/auth/session")).json();
  const other = await page.request.post("/api/v1/workouts", {
    headers: { Origin: new URL(testOptions.baseURL!).origin, "X-CSRF-Token": csrfToken },
    data: { utcOffsetMinutes: 180 },
  });
  expect(other.status()).toBe(201);
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Начать сегодня" }).click();
  await expect(dialog.getByRole("link", { name: "Продолжить тренировку" })).toBeVisible();
  await page.route(overviewURL, (route) => route.abort(), { times: 1 });
  await dialog.getByRole("button", { name: "Закрыть" }).click();
  await expect(page.getByRole("button", { name: "Повторить", exact: true })).toBeVisible();
  const resume = page.getByRole("link", { name: "Продолжить тренировку" });
  await expect(resume).toBeVisible();
  await expect(
    page.getByRole("navigation").getByRole("link", { name: "Продолжить" }),
  ).toBeVisible();
  const recording = await page.context().newPage();
  await recording.goto((await resume.getAttribute("href"))!);
  await expect(recording).toHaveURL("/app/workouts/new");
  expect((await (await page.request.get(activeWorkout)).json()).id).toBe((await other.json()).id);
  await recording.getByRole("main").getByRole("button", { name: "Отменить тренировку" }).click();
  await recording.getByRole("dialog").getByRole("button", { name: "Отменить тренировку" }).click();
  await expect(recording).toHaveURL("/app");
  await expect(page.getByRole("navigation").getByRole("button", { name: "Начать" })).toBeEnabled();
  await expect(resume).toHaveCount(0);
  await recording.close();
  await deleteCompletedWorkouts(page, [summaryApiPath(record)]);
});

test.describe("today's plan on the diary", () => {
  test.use({ timezoneId: "Pacific/Kiritimati" });
  const today = () => new Date(Date.now() + 14 * 3600_000).toISOString().slice(0, 10);

  async function deletePlans(page: Page, plans: [string, number][]) {
    const { csrfToken } = await (await page.request.get("/api/v1/auth/session")).json();
    const headers = { Origin: new URL(page.url()).origin, "X-CSRF-Token": csrfToken };
    for (const [id, version] of plans) {
      const url = `/api/v1/workouts/${id}/plan?version=${version}`;
      expect((await page.request.delete(url, { headers })).status()).toBe(204);
    }
  }

  test("a late save updates the open diary without starting today's plan", async ({ page }) => {
    const main = page.getByRole("main");
    const card = main.getByRole("region", { name: "Тренировка на сегодня" });
    await page.goto("/app/calendar");
    await main.getByRole("link", { name: "Запланировать тренировку" }).click();
    await main.getByLabel("Название тренировки").fill("Вечерняя прогулка");
    const pending = Promise.withResolvers<void>();
    const endpoint = "**/api/v1/workouts/plans";
    await page.route(endpoint, async (route) => {
      await pending.promise;
      await route.continue();
    });
    const saved = page.waitForResponse(endpoint);
    try {
      await main.getByRole("button", { name: "Сохранить план" }).click();
      await expect(main.getByRole("button", { name: "Сохраняем…" })).toBeDisabled();
      await page.goBack();
      await page.getByRole("link", { name: "Главная" }).click();
      await expect(main.getByRole("link", { name: "Открыть календарь" })).toBeVisible();
      await expect(card).toHaveCount(0);
    } finally {
      pending.resolve();
    }

    const { id, version } = await (await saved).json();
    await expect(card.getByRole("heading", { name: "Вечерняя прогулка" })).toBeVisible();
    await expect(card.getByRole("button", { name: "Начать по плану" })).toBeEnabled();
    await main.getByRole("link", { name: "Открыть календарь" }).click();
    await expect(main.getByRole("button", { name: /Вечерняя прогулка/ })).toContainText(
      "Запланировано",
    );
    await expectNoActiveWorkout(page);
    await deletePlans(page, [[id, version]]);
  });

  test("a late confirmation keeps the chosen second plan on the diary", async ({ page }) => {
    await createPlan(page, today(), "Силовая", { empty: true });
    const main = page.getByRole("main");
    const chooser = main.getByRole("combobox", { name: "Выберите план" });
    await page.goto("/app/calendar");
    await main.getByRole("link", { name: "Запланировать ещё" }).click();
    await main.getByLabel("Название тренировки").fill("Пробежка");
    const committed = Promise.withResolvers<string>();
    const pending = Promise.withResolvers<void>();
    await page.route("**/api/v1/workouts/plans", async (route) => {
      const response = await route.fetch();
      committed.resolve((await response.json()).id);
      await pending.promise;
      await route.fulfill({ response });
    });
    await main.getByRole("button", { name: "Сохранить план" }).click();
    const second = await committed.promise;
    try {
      await page.goBack();
      await page.getByRole("link", { name: "Главная" }).click();
      const first = await chooser.inputValue();
      await chooser.selectOption({ label: "2. Пробежка" });
      const refreshed = page.waitForResponse((response) => overviewURL(new URL(response.url())));
      pending.resolve();
      await refreshed;
      await expect(chooser).toHaveValue(second);
      await expectNoActiveWorkout(page);
      await deletePlans(page, [
        [first, 1],
        [second, 1],
      ]);
    } finally {
      pending.resolve();
    }
  });

  test("plan twice from today's card, start the second from home and resume it", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/app/calendar");
    const main = page.getByRole("main");
    const date = today();
    const plans = main.getByRole("button", { name: /Запланировано/ });
    const again = main.getByRole("link", { name: "Запланировать ещё" });
    const first = main.getByRole("link", { name: "Запланировать тренировку" });
    await expect(main.getByRole("button", { name: "Начать тренировку" })).toBeVisible();
    const ids: string[] = [];
    for (const [link, name] of [
      [first, "Силовая"],
      [again, "Пробежка"],
    ] as const) {
      await expect(link).toHaveAttribute("href", "/app/workouts/plans/new?date=" + date);
      await link.click();
      const field = main.getByLabel("Дата", { exact: true });
      await expect(field).toHaveValue(date);
      await expect(field).toHaveAttribute("min", date);
      await main.getByLabel("Название тренировки").fill(name);
      const saved = page.waitForResponse("**/api/v1/workouts/plans");
      await main.getByRole("button", { name: "Сохранить план" }).click();
      ids.push((await (await saved).json()).id);
      await expect(plans).toHaveCount(ids.length);
      await expect(again).toHaveCount(1);
      await expect(first).toHaveCount(0);
    }
    await page.reload();
    await expect(plans).toContainText(["Силовая", "Пробежка"]);
    await expectNoActiveWorkout(page);
    await page.getByRole("link", { name: "Главная" }).click();
    const chooser = main.getByRole("combobox", { name: "Выберите план" });
    await expect(chooser.getByRole("option")).toHaveText(["1. Силовая", "2. Пробежка"]);
    await chooser.selectOption({ index: 1 });
    await expectNoActiveWorkout(page);
    await main.getByRole("button", { name: "Начать по плану" }).click();
    await expect(main.getByRole("heading", { name: "Пробежка" })).toBeVisible();
    const lookup = Promise.withResolvers<void>();
    await page.route(
      "**/api/v1/workouts/active",
      async (route) => {
        await lookup.promise;
        await route.continue();
      },
      { times: 1 },
    );
    try {
      await page.goto("/app/calendar");
      await expect(plans).toContainText(["Силовая"]);
      await expect(again).toBeVisible();
      await expect(main.getByRole("button", { name: "Начать по плану" })).toHaveCount(0);
    } finally {
      lookup.resolve();
    }
    const active = main.getByRole("region", { name: "Активная тренировка" });
    await expect(active.getByRole("heading")).toHaveText("Пробежка");
    await active.getByRole("link", { name: "Продолжить" }).click();
    await expect(main.getByRole("heading", { name: "Пробежка" })).toBeVisible();
    await main.getByRole("button", { name: "Отменить тренировку" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Отменить тренировку" }).click();
    await expect(plans).toHaveCount(2);
    // Cancelling the workout restores the second plan at the next version.
    await deletePlans(page, [
      [ids[0], 1],
      [ids[1], 2],
    ]);
  });

  test("choose the second plan, recover a lost response and restore it after cancellation", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const date = today();
    const first = await createPlan(page, date, "", { empty: true });
    const { path, headers } = await createPlan(page, date, "Грудь и кардио");
    const main = page.getByRole("main");
    const card = main.getByRole("region", { name: "Тренировка на сегодня" });
    const select = card.getByRole("combobox", { name: "Выберите план" });
    const start = card.getByRole("button", { name: "Начать по плану" });
    await page.goto("/app");
    await expect(select.getByRole("option")).toHaveText(["1. Без названия", "2. Грудь и кардио"]);
    await expect(card.getByText("Упражнения пока не добавлены")).toBeVisible();
    await expect(start).toBeEnabled();
    await select.press("ArrowDown");
    await expect(card.getByText("20 мин · 3 км")).toBeVisible();

    const pending = Promise.withResolvers<void>();
    const attempts: number[] = [];
    await page.route("**" + path + "/start", async (route) => {
      expect(route.request().postDataJSON()).toEqual({ version: 1, utcOffsetMinutes: 840 });
      const response = await route.fetch();
      attempts.push(response.status());
      await pending.promise;
      if (attempts.length === 1) await route.abort();
      else await route.fulfill({ response });
    });
    await start.click();
    await expect(select).toBeDisabled();
    await expect(card.getByRole("button")).toBeDisabled();
    pending.resolve();
    await main.getByRole("alert").getByRole("button", { name: "Повторить" }).click();
    await expect(page).toHaveURL("/app/workouts/new");
    expect(attempts).toEqual([201, 200]);
    await expect(main.getByRole("heading", { name: "Грудь и кардио" })).toBeVisible();
    await expect(main.getByText("План · 20 мин · 3 км")).toBeVisible();
    await main.getByRole("link", { name: "Свернуть" }).click();
    const resume = main.getByRole("link", { name: "Продолжить тренировку" });
    await expect(resume).toBeVisible();
    await expect(card).toHaveCount(0);
    await resume.click();
    await main.getByRole("button", { name: "Отменить тренировку" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Отменить тренировку" }).click();
    await expect(page).toHaveURL("/app/calendar");
    await page.getByRole("link", { name: "Главная" }).click();
    await expect(select.getByRole("option")).toHaveCount(2);
    await select.selectOption({ index: 1 });
    await expect(card.getByText("3 подхода")).toBeVisible();
    expect((await page.request.delete(first.path + "?version=1", { headers })).status()).toBe(204);
    expect((await page.request.delete(path + "?version=2", { headers })).status()).toBe(204);
  });

  test("refresh stale plans when another tab edits or deletes them", async ({ page }) => {
    const date = today();
    const { path, headers } = await createPlan(page, date, "Утро");
    await page.goto("/app");
    const alert = page.getByRole("main").getByRole("alert");
    const card = page.getByRole("region", { name: "Тренировка на сегодня" });
    const start = card.getByRole("button", { name: "Начать по плану" });
    await expect(card.getByText("Утро")).toBeVisible();
    const edited = await page.request.put(path, {
      headers,
      data: { date, name: "Вечер", notes: "", exercises: [], version: 1, utcOffsetMinutes: -720 },
    });
    expect(edited.status()).toBe(200);
    await start.click();
    await expect(alert).toContainText("План изменился");
    await expect(card.getByText("Вечер")).toBeVisible();
    await expect(card.getByText("Упражнения пока не добавлены")).toBeVisible();
    expect((await page.request.delete(path + "?version=2", { headers })).status()).toBe(204);
    await start.click();
    await expect(alert).toContainText("План больше недоступен");
    await expect(page.getByText("Первая запись")).toBeVisible();
    await expect(card).toHaveCount(0);
  });

  test("keep the selected plan visible after an exercise conflict", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    const date = today();
    const first = await createPlan(page, date, "Утро", { empty: true });
    const name = "Вечерняя тренировка по плаванию и силовой подготовке";
    const second = await createPlan(page, date, name);
    await page.goto("/app");
    const card = page.getByRole("region", { name: "Тренировка на сегодня" });
    const select = card.getByRole("combobox");
    await select.selectOption({ index: 1 });
    const chosen = await select.inputValue();
    await page.route("**" + second.path + "/start", (route) =>
      route.fulfill({ status: 409, json: { code: "plan_exercise_changed" } }),
    );
    await Promise.all([
      page.waitForResponse((response) => overviewURL(new URL(response.url()))),
      card.getByRole("button", { name: "Начать по плану" }).click(),
    ]);
    await expect(select).toHaveValue(chosen);
    await expect(card.getByText("3 подхода")).toBeVisible();
    await expect(page.getByRole("link", { name: "Изменить план" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    for (const { path, headers } of [first, second])
      expect((await page.request.delete(path + "?version=1", { headers })).status()).toBe(204);
  });

  test("prioritize a workout started elsewhere and keep the selected plan", async ({ page }) => {
    const { path, headers } = await createPlan(page, today(), "Вечер");
    await page.goto("/app");
    const main = page.getByRole("main");
    const start = main.getByRole("button", { name: "Начать по плану" });
    await expect(start).toBeVisible();
    const other = await page.request.post("/api/v1/workouts", {
      headers,
      data: { utcOffsetMinutes: 840 },
    });
    expect(other.status()).toBe(201);
    await page.route(overviewURL, (route) => route.abort(), { times: 1 });
    await start.click();
    const resume = main.getByRole("link", { name: "Продолжить тренировку" });
    const retry = main.getByRole("button", { name: "Повторить" });
    await expect(retry).toBeVisible();
    await expect(resume).toBeVisible();
    await retry.click();
    await expect(retry).toHaveCount(0);
    await expect(
      main.getByRole("region", { name: "Текущая неделя" }).getByRole("heading"),
    ).toHaveText("1 план");
    await expect(resume).toBeVisible();
    await expect(start).toHaveCount(0);
    await resume.click();
    await expect(page).toHaveURL("/app/workouts/new");
    const { id } = await other.json();
    expect((await (await page.request.get("/api/v1/workouts/active")).json()).id).toBe(id);
    await main.getByRole("button", { name: "Отменить тренировку" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Отменить тренировку" }).click();
    await expect(start).toBeVisible();
    expect((await page.request.delete(path + "?version=1", { headers })).status()).toBe(204);
  });
});

test.describe("workout planning", planTests);

async function saveCopy(page: Page, sourceId: string) {
  const saving = page.waitForResponse("**/api/v1/workouts/plans");
  await page.getByRole("button", { name: "Сохранить план" }).click();
  const response = await saving;
  expect(response.request().postDataJSON().copyFrom).toBe(sourceId);
  expect(response.status()).toBe(201);
  const plan = await response.json();
  expect(plan.id).not.toBe(sourceId);
  return plan;
}

async function checkCopyAndCleanUp(page: Page, path: string, original: unknown, copyId: string) {
  expect(await (await page.request.get(path)).json()).toEqual(original);
  expect((await page.request.get("/api/v1/workouts/active")).status()).toBe(204);
  await deleteCompletedWorkouts(page, [path, `/api/v1/workouts/${copyId}/plan`]);
}

test("the week opens today's result and shows each new plan and workout copy", async ({ page }) => {
  const today = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
  const record = await completedWorkout(page, today, "Утренняя прогулка", "");
  const main = page.getByRole("main");
  const week = main.getByRole("region", { name: "Текущая неделя" });
  const current = week.locator('time[aria-current="date"]');
  const home = page.getByRole("link", { name: "Главная" });
  const entries = main.getByRole("listitem");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/app");
  await expect(week.getByRole("heading")).toHaveText("1 занятие");
  await week.getByRole("link", { name: /завершено 1 занятие/ }).click();
  await main.getByRole("link", { name: "Запланировать тренировку" }).click();
  await main.getByLabel("Название тренировки").fill("Вечерний бег");
  const saving = page.waitForResponse("**/api/v1/workouts/plans");
  await main.getByRole("button", { name: "Сохранить план" }).click();
  const plan = await (await saving).json();
  await expect(entries).toContainText(["Вечерний бег", "Утренняя прогулка"]);

  await home.click();
  await expect(week.getByRole("heading")).toHaveText("1 занятие · 1 план");
  const marks = await current.evaluate((day) => {
    const dot = getComputedStyle(day, "::after");
    const ring = getComputedStyle(day, "::before");
    return {
      dot: dot.backgroundColor === getComputedStyle(day).color,
      ring: ring.borderStyle === "solid",
      separate: dot.left !== ring.left,
    };
  });
  expect(marks).toEqual({ dot: true, ring: true, separate: true });
  await week.getByRole("link", { name: /завершено 1 занятие, 1 план/ }).click();
  await expect(main.getByRole("button", { pressed: true })).toHaveAttribute("aria-current", "date");
  await expect(entries).toContainText(["Вечерний бег", "Утренняя прогулка"]);
  await main.locator(`a[href="${record}"]`).click();
  await expect(page).toHaveURL(record);
  await main.getByRole("button", { name: "Копировать на дату" }).click();
  await page.getByRole("link", { name: "Редактировать копию" }).click();
  const copy = await saveCopy(page, record.split("/").at(-1)!);
  await expect(entries).toHaveCount(3);

  await page.setViewportSize({ width: 1280, height: 844 });
  await home.click();
  await expect(week.getByRole("heading")).toHaveText("1 занятие · 2 плана");
  await week.getByRole("link", { name: /завершено 1 занятие, 2 плана/ }).click();
  await expect(entries).toContainText(["Вечерний бег", "Утренняя прогулка", "Утренняя прогулка"]);
  await deleteCompletedWorkouts(page, [
    summaryApiPath(record),
    `/api/v1/workouts/${plan.id}/plan`,
    `/api/v1/workouts/${copy.id}/plan`,
  ]);
});

test("copy a saved plan to today with its ordered goals and a separate identity", async ({
  page,
}) => {
  const today = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
  const { path } = await createPlan(page, today, "Ноги и кардио");
  const original = await (await page.request.get(path)).json();
  await page.goto("/app/calendar");
  const entry = page.getByRole("listitem").filter({ hasText: "Ноги и кардио" });
  const copy = entry.getByRole("button", { name: "Копировать на дату" });
  await expect(copy).toBeVisible();
  await page.setViewportSize({ width: 320, height: 568 });
  await copy.click();
  const dialog = page.getByRole("dialog", { name: "Дата копии" });
  await expect(dialog.getByRole("button", { name: "Предыдущий месяц" })).toBeDisabled();
  const wrappedDays = await dialog.locator("button[aria-pressed]").evaluateAll((days) =>
    days
      .filter((day) => {
        const range = document.createRange();
        range.selectNodeContents(day);
        return range.getClientRects().length > 1;
      })
      .map((day) => day.textContent),
  );
  expect(wrappedDays).toEqual([]);
  await dialog.getByRole("link", { name: "Редактировать копию" }).click();
  await expect(page.getByLabel(/^Повторения, подход 2/)).toHaveValue("10");
  await expect(page.getByLabel(/^Дистанция, км/)).toHaveValue("3");
  const plan = await saveCopy(page, original.id);
  expect(plan).toMatchObject({
    name: "Ноги и кардио",
    date: today,
    status: "planned",
    exercises: [
      {
        exerciseId: "18",
        sets: [
          { weightGrams: 60000, reps: 12 },
          { weightGrams: 70000, reps: 10 },
          { weightGrams: 80000, reps: 8 },
        ],
      },
      { exerciseId: "33", cardio: { durationMinutes: 20, distanceMeters: 3000 } },
    ],
  });
  await expect(entry).toHaveCount(2);
  await checkCopyAndCleanUp(page, path, original, plan.id);
});

test("copy a completed workout to a future day without changing its results or starting it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const record = await completedWorkout(page, "2024-12-16", "Утро в зале", "Заметка о результате");
  const path = summaryApiPath(record);
  const source = await (await page.request.get(path)).json();
  await page.goto(record);
  const copy = page.getByRole("button", { name: "Копировать на дату" });
  await expect(copy).toBeVisible();
  await copy.click();
  const dialog = page.getByRole("dialog", { name: "Дата копии" });
  await dialog.getByRole("button", { name: "Отмена" }).click();
  await expect(page).toHaveURL(record);
  await copy.click();
  await dialog.getByRole("button", { name: "Следующий месяц" }).click();
  await dialog.getByRole("button", { name: /, 15 .*будущая дата/ }).click();
  const date = await page.evaluate(() => {
    const now = new Date();
    return new Date(Date.UTC(now.getFullYear(), now.getMonth() + 1, 15)).toISOString().slice(0, 10);
  });
  await dialog.getByRole("link", { name: "Редактировать копию" }).click();
  await expect(page.getByRole("heading", { name: "Утро в зале" })).toBeVisible();
  const reps = page.getByLabel(/^Повторения, подход 1/);
  await expect(reps).toHaveValue("");
  await expect(page.getByLabel(/^Вес, кг, подход 1/)).toHaveValue("");
  await expect(page.getByLabel(/^Время, мин/)).toHaveValue("");
  await reps.fill("8");
  const plan = await saveCopy(page, source.id);
  expect(plan).toMatchObject({
    name: "Утро в зале",
    notes: "",
    date,
    status: "planned",
    exercises: [
      { exerciseId: "18", sets: [{ weightGrams: null, reps: 8 }] },
      { exerciseId: "33", cardio: { durationMinutes: null, distanceMeters: null } },
    ],
  });
  await expect(page).toHaveURL("/app/calendar");
  await expect(page.getByRole("button", { name: /Утро в зале.*Запланировано/ })).toBeVisible();
  await checkCopyAndCleanUp(page, path, source, plan.id);
});

test.describe("calendar plan starts", planStartTests);

test("calendar keeps the selected past date through retry, reload and completion", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date("2024-02-29T22:30:00Z"));
  await page.goto("/app/calendar");
  const main = page.getByRole("main");
  const previous = main.getByRole("button", { name: "Предыдущий месяц" });
  await expect(main.getByText("В марте пока нет тренировок.")).toBeVisible();
  await expect(main.getByRole("button", { name: "Начать тренировку" })).toBeVisible();
  await previous.click();
  const selected = main.getByRole("button", { name: /29 февраля 2024/ });
  await selected.click();
  await expect(main.getByText("В феврале пока нет тренировок.")).toBeVisible();
  const dates: string[] = [];
  await page.route("**/api/v1/workouts", async (route) => {
    dates.push(route.request().postDataJSON().date);
    if (dates.length === 1) await route.abort();
    else await route.continue();
  });
  await main.getByRole("button", { name: "Добавить за 29 февраля" }).click();
  const retry = main.getByRole("alert").getByRole("button", { name: "Повторить" });
  await expect(retry).toBeVisible();
  await main.getByRole("button", { name: /28 февраля 2024/ }).click();
  await expect(main.getByRole("alert")).toContainText("за 29 февраля 2024");
  await retry.click();
  const date = page.getByLabel("Дата", { exact: true });
  await expect(date).toHaveValue("2024-02-29");
  expect(dates).toEqual(["2024-02-29", "2024-02-29"]);
  await page.reload();
  await expect(date).toHaveValue("2024-02-29");
  await expect(main.getByText("Запись задним числом")).toBeVisible();
  await expect(main.getByRole("group", { name: "Время с начала тренировки" })).toHaveCount(0);
  await expect(main.locator("header time")).toHaveCount(0);
  await collapseAndResumeBackdatedWorkout(page, "2024-02-29");
  await page.getByRole("link", { name: "Открыть каталог" }).click();
  await addExercise(page, "Бег");
  await page.getByLabel(/Время, мин, «Бег»/).fill("20");
  await page.getByRole("button", { name: "Отметить бег выполненным" }).click();
  await page.getByRole("button", { name: "Завершить тренировку", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("29 февраля 2024");
  await expect(dialog).toContainText("Не указана");
  await expect(dialog).toContainText("Время заполнения дневника не учитывается.");
  await dialog.getByRole("button", { name: "Завершить тренировку" }).click();
  await expect(page.getByRole("heading", { name: "Итоги тренировки" })).toBeVisible();
  await expect(page.locator("time")).toHaveAttribute("datetime", "2024-02-29");
  async function expectOnlyRunDuration() {
    await expect(main.getByText("Не указана", { exact: true })).toBeVisible();
    await expect(main).not.toContainText("включая отдых");
    await expect(main).toContainText("20 минут");
  }
  await expectOnlyRunDuration();
  await page.getByRole("link", { name: "Открыть календарь" }).click();
  await previous.click();
  await expect(selected).toHaveAccessibleName(/завершено 1 занятие/);
  await selected.click();
  await expect(main.getByRole("link", { name: /20 мин/ })).toBeVisible();
  await expect(main.getByRole("button", { name: /Добавить за/ })).toHaveCount(0);
  await page.getByRole("link", { name: "Главная" }).click();
  const week = main.getByRole("region", { name: "Текущая неделя" });
  await expect(week.getByRole("heading")).toHaveText("1 занятие");
  const completed = week.getByRole("link", { name: /29 февраля.*завершено 1 занятие/ });
  await expect(completed).toHaveText("29");
  await completed.click();
  await expect(selected).toHaveAttribute("aria-pressed", "true");
  await main.getByRole("link", { name: /20 мин/ }).click();
  await expectOnlyRunDuration();
});

test("workout volume compares consecutive sessions and explains missing weights", async ({
  page,
}) => {
  const first = await completedWorkout(page, "2024-12-15", "Ноги", "", { weightGrams: 75000 });
  const last = await completedWorkout(page, "2024-12-18", "Грудь и кардио", "", {
    weightGrams: 87500,
  });
  const volume = page.getByRole("region", { name: "Тренировочный объём" });
  const breakdown = page.getByRole("region", { name: "Расчёт объёма" });
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(width === 1280 ? last : last + "/summary");
    await expect(volume).toContainText("+150 кг");
    await expect(volume).toContainText("1 050 кг");
    await expect(volume).toContainText("900 кг");
    await volume.getByRole("button", { name: "Как считали" }).click();
    await expect(breakdown).toContainText("15 декабря");
    await expect(breakdown).toContainText("+150 кг");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
  const missing = await completedWorkout(page, "2024-12-17", "Жим", "", { weightGrams: null });
  await page.goto(missing + "/summary");
  await expect(volume).toContainText("Нет данных о весе");
  await expect(volume).toContainText("15 декабря — 900 кг. Сравнить объём нельзя.");
  await expect(volume).toContainText("1 подход · 12 повторов");
  await page.goto(last + "/summary");
  await expect(volume).toContainText("17 декабря вы записали только повторы.");
  await expect(volume).not.toContainText("+150 кг");
  await deleteCompletedWorkouts(page, [first, missing, last].map(summaryApiPath));
});

test("summary distinguishes opposite changes in one set and in cardio in each theme", async ({
  page,
}) => {
  const first = await completedWorkout(page, "2024-12-15", "Жим", "", {
    weightGrams: 70000,
    reps: 10,
  });
  const last = await completedWorkout(page, "2024-12-18", "Жим", "", {
    weightGrams: 75000,
    reps: 8,
    durationMinutes: 18,
    distanceMeters: 3200,
  });
  await page.goto(last + "/summary");
  const bench = page.getByRole("table", { name: "Жим штанги лёжа" });
  const weight = bench.getByText("+5 кг", { exact: true });
  const reps = bench.getByText("−2 повтора", { exact: true });
  const run = page.getByRole("table", { name: "Бег" });
  const volume = page.getByRole("region", { name: "Тренировочный объём" });
  await volume.getByRole("button", { name: "Как считали" }).click();
  const breakdown = page.getByRole("region", { name: "Расчёт объёма" });
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(weight).toBeVisible();
    await expect(reps).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
  for (const [colorScheme, up, down] of [
    ["light", "rgb(19, 116, 76)", "rgb(180, 57, 38)"],
    ["dark", "rgb(102, 225, 165)", "rgb(255, 170, 153)"],
  ] as const) {
    await page.emulateMedia({ colorScheme });
    await expect(weight).toHaveCSS("color", up);
    await expect(reps).toHaveCSS("color", down);
    await expect(run.getByText("−2 мин", { exact: true })).toHaveCSS("color", down);
    await expect(run.getByText("+0,2 км", { exact: true })).toHaveCSS("color", up);
    await expect(volume.getByText("−100 кг")).toHaveCSS("color", down);
    await expect(breakdown.getByText("−100 кг")).toHaveCSS("color", down);
  }
  await deleteCompletedWorkouts(page, [first, last].map(summaryApiPath));
});

test("summary distinguishes missing distance from unchanged time and load", async ({ page }) => {
  const first = await completedWorkout(page, "2024-12-15", "Зал", "", { distanceMeters: null });
  const last = await completedWorkout(page, "2024-12-18", "Зал", "");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(last + "/summary");
  const run = page.getByRole("region", { name: "Бег" });
  const distance = run.getByRole("row", { name: /Дистанция/ });
  await expect(distance.getByRole("cell")).toHaveText(["—", "3 км", "—"]);
  await expect(run.getByText("Дистанция за 15 декабря не указана.")).toBeVisible();
  const neutral = "rgb(83, 109, 99)";
  await expect(distance.getByRole("cell").last()).toHaveCSS("color", neutral);
  await expect(run.getByText("Без изменений", { exact: true })).toHaveCSS("color", neutral);
  const bench = page.getByRole("table", { name: "Жим штанги лёжа" });
  await expect(bench.getByText("Без изменений", { exact: true })).toHaveCSS("color", neutral);
  const volume = page.getByRole("region", { name: "Тренировочный объём" });
  await expect(volume.getByText("Без изменений")).toHaveCSS("color", neutral);
  await deleteCompletedWorkouts(page, [first, last].map(summaryApiPath));
});

type PreviousResults = {
  exerciseId?: string;
  weightGrams?: number | null;
  reps?: number;
  durationMinutes?: number;
  distanceMeters?: number | null;
};

async function completedWorkout(
  page: Page,
  date: string,
  name: string,
  notes: string,
  {
    exerciseId = "18",
    weightGrams = 62750,
    reps = 12,
    durationMinutes = 20,
    distanceMeters = 3000,
  }: PreviousResults = {},
) {
  const { csrfToken } = await (await page.request.get("/api/v1/auth/session")).json();
  const headers = { Origin: new URL(testOptions.baseURL!).origin, "X-CSRF-Token": csrfToken };
  const start = await page.request.post("/api/v1/workouts", {
    headers,
    data: { date, utcOffsetMinutes: 180 },
  });
  expect(start.status()).toBe(201);
  const { id, version } = await start.json();
  const path = "/api/v1/workouts/" + id;
  const details = await page.request.put(path + "/details", {
    headers,
    data: { name, date, notes, version },
  });
  expect(details.status()).toBe(200);
  const results = await page.request.put(path + "/exercises", {
    headers,
    data: {
      version: (await details.json()).version,
      exercises: [
        {
          id: randomUUID(),
          exerciseId,
          sets: [{ id: randomUUID(), weightGrams, reps, completed: true }],
        },
        {
          id: randomUUID(),
          exerciseId: "33",
          cardio: { durationMinutes, distanceMeters, completed: true },
        },
      ],
    },
  });
  expect(results.status()).toBe(200);
  const done = await page.request.put(path + "/completion", {
    headers,
    data: { version: (await results.json()).version },
  });
  expect(done.status()).toBe(200);
  return "/app/workouts/" + id;
}

function summaryApiPath(record: string) {
  return record.replace("/app/", "/api/v1/") + "/summary";
}

async function deleteCompletedWorkouts(page: Page, paths: string[]) {
  const { csrfToken } = await (await page.request.get("/api/v1/auth/session")).json();
  const headers = { Origin: new URL(testOptions.baseURL!).origin, "X-CSRF-Token": csrfToken };
  for (const path of paths) {
    const { version } = await (await page.request.get(path)).json();
    expect((await page.request.delete(path + "?version=" + version, { headers })).status()).toBe(
      204,
    );
  }
}

for (const width of [320, 390, 1440]) {
  test(`starts and resumes a workout from empty exercise history at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 844 });
    const history = "/app/exercises/34/history";
    await page.goto(history);
    const main = page.getByRole("main");
    const start = main.getByRole("button", { name: "Начать тренировку" });
    await expect(main.getByRole("heading", { name: "Ходьба" })).toBeVisible();
    await expect(main.getByText(/укажите время и отметьте выполнение/i)).toBeVisible();
    await expect(start).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);

    await start.click();
    await expect(page).toHaveURL("/app/workouts/new");
    await expect(main.getByRole("heading", { name: "Активная тренировка" })).toBeVisible();
    await expect(main.getByText("Пока нет упражнений")).toBeVisible();
    await main.getByRole("link", { name: "Открыть каталог" }).click();
    await addExercise(page, "Ходьба");
    const minutes = main.getByLabel(/^Время, мин, «Ходьба»/);
    await minutes.fill("25");
    await main.getByRole("button", { name: "Отметить «Ходьба»", exact: true }).click();
    await expect(main.getByText("Изменения сохранены")).toBeVisible();

    await page.goto(history);
    await start.click();
    await expect(minutes).toHaveValue("25");
    await main.getByRole("button", { name: "Завершить тренировку", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Завершить тренировку" }).click();
    await expect(main.getByRole("heading", { name: "Итоги тренировки" })).toBeVisible();
    const summary = new URL(page.url()).pathname.replace("/app/", "/api/v1/");
    await page.goto(history);
    await expect(main.getByRole("listitem")).toContainText("25 минут");
    await expect(start).toHaveCount(0);
    await deleteCompletedWorkouts(page, [summary]);
  });

  test(`opens exercise history from the catalog, personal exercise and completed workout at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    const name = "Тяга с резинкой";
    await page.goto("/app/exercises");
    const main = page.getByRole("main");
    const search = main.getByRole("searchbox");
    const edit = main.getByRole("button", { name: `Изменить упражнение «${name}»` });
    const dialog = page.getByRole("dialog");
    await search.fill(name);
    await main.getByRole("button", { name: "Создать упражнение" }).click();
    await expect(dialog.getByText("В дневнике")).toHaveCount(0);
    await dialog.getByRole("combobox").selectOption("back");
    const created = page.waitForResponse(
      (response) => response.url().endsWith("/api/v1/exercises") && response.status() === 201,
    );
    await dialog.getByRole("button", { name: "Создать", exact: true }).click();
    const { id } = await (await created).json();
    const history = `/app/exercises/${id}/history`;
    const back = main.getByRole("link", { name: "Назад к упражнениям" });
    await edit.click();
    await expect(dialog.getByText("0 тренировок")).toBeVisible();
    await dialog.getByRole("link", { name: "История упражнения" }).click();
    await expect(page).toHaveURL(history);
    await expect(main.getByText(/Пока нет завершённых тренировок/)).toBeVisible();
    await expect(main.getByText(/отметьте хотя бы один выполненный подход/i)).toBeVisible();
    await expect(main.getByRole("button", { name: "Начать тренировку" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await expect(search).toHaveCount(0);
    await back.click();
    await expect(search).toHaveValue(name);

    const older = await completedWorkout(page, "2024-12-15", "Зал", "", { exerciseId: id });
    const newer = await completedWorkout(page, "2024-12-18", "Утро", "", {
      exerciseId: id,
      weightGrams: 65000,
    });
    const summaries = new Set<string>();
    page.on("request", (request) => {
      const path = new URL(request.url()).pathname;
      if (/^\/api\/v1\/workouts\/\d+\/summary$/.test(path)) summaries.add(path);
    });
    await edit.click();
    await expect(dialog.getByText("2 тренировки")).toBeVisible();
    await dialog.getByRole("link", { name: "История упражнения" }).click();
    await expect(main.getByRole("heading", { name: "История упражнения" })).toBeVisible();
    await expect(main.locator("time")).toHaveText(["18 декабря 2024", "15 декабря 2024"]);
    const cards = main.getByRole("list", { name: "Завершённые тренировки" }).getByRole("listitem");
    await expect(cards.getByRole("table")).toHaveCount(2);
    await expect(cards.getByText("1 подход", { exact: true })).toHaveCount(2);
    await expect(cards.getByText("Длительность")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    const compare = main.getByRole("link", { name: "Сравнить результаты" });
    if (width >= 1024) {
      await expect(page.getByRole("link", { name: "Упражнения", exact: true })).toHaveAttribute(
        "aria-current",
        "location",
      );
      await expect(compare).toHaveAttribute("href", newer + "/summary#exercise-" + id + "-1");
      await expect(main.getByRole("heading", { name: "2 тренировки" })).toBeVisible();
      await expect(main.getByText("15 и 18 декабря")).toBeVisible();
      await expect(main.getByText("В первом подходе вес вырос на 2,25 кг.")).toBeVisible();
      expect([...summaries]).toEqual([summaryApiPath(newer)]);
    } else {
      await expect(compare).toHaveCount(0);
    }
    await back.click();
    const fromCatalog = main.getByRole("link", { name: `История упражнения «${name}»` });
    await expect(fromCatalog).toHaveCSS("white-space", "nowrap");
    await fromCatalog.click();
    await expect(page).toHaveURL(history);
    for (const [card, title, weight, url] of [
      [cards.first(), "Утро", "65", newer],
      [cards.last(), "Зал", "62,75", older],
    ] as const) {
      await expect(card.getByText(title, { exact: true })).toBeVisible();
      await expect(card.getByRole("cell")).toHaveText([weight, "12"]);
      await card.getByRole("link", { name: /^Открыть тренировку/ }).click();
      await expect(page).toHaveURL(url);
      const results = main.getByRole("table", { name });
      await expect(results.getByRole("cell")).toHaveText(
        url === newer ? [weight, "12", /Рекорд по весу\s*62,75 → 65 кг/] : [weight, "12"],
      );
      if (url === newer) {
        await main.getByText("Личные рекорды").click();
        await expect(main.getByText("+2,25 кг", { exact: true })).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      }
      await main.getByRole("link", { name, exact: true }).click();
      await expect(page).toHaveURL(history);
    }
    await cards
      .last()
      .getByRole("link", { name: /^Открыть тренировку/ })
      .click();
    await main.getByRole("link", { name: "Бег", exact: true }).click();
    const run = cards.filter({ has: page.locator(`a[href="${older}"]`) });
    await expect(run.locator("dd")).toHaveText(["20 минут", "3 км"]);
    await expect(run.getByRole("table")).toHaveCount(0);
    await run.getByRole("link", { name: /^Открыть тренировку/ }).click();
    await expect(page).toHaveURL(older);
    await expect(main.getByRole("region", { name: "Бег" }).locator("dd")).toHaveText([
      "20 минут",
      "3 км",
    ]);
    await main.getByRole("link", { name, exact: true }).click();
    await expect(page).toHaveURL(history);
    await back.click();
    await page.route("**/api/v1/exercises/*/history?countOnly=true", (route) =>
      route.fulfill({ status: 503 }),
    );
    await edit.click();
    await expect(dialog.getByText("—")).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Сохранить" })).toBeEnabled();
    await dialog.getByRole("button", { name: "Архивировать" }).click();
    await page
      .getByRole("dialog", { name: "Архивировать упражнение?" })
      .getByRole("button", { name: "Архивировать" })
      .click();
    await expect(dialog).toHaveCount(0);
    await page.goto(newer);
    await main.getByRole("link", { name, exact: true }).click();
    await expect(cards.getByRole("table")).toHaveCount(2);
    if (width < 1024) expect(summaries.size).toBe(0);
    await deleteCompletedWorkouts(page, [older, newer].map(summaryApiPath));
  });
}

test("opens the matching comparison table from desktop history and tolerates a failed summary", async ({
  page,
}) => {
  const older = await completedWorkout(page, "2024-12-15", "Зал", "");
  const newer = await completedWorkout(page, "2024-12-18", "Утро", "");
  const paths = [older, newer].map(summaryApiPath);
  await page.setViewportSize({ width: 1023, height: 400 });
  const history = "/app/exercises/33/history";
  await page.goto(history);
  const main = page.getByRole("main");
  const compare = main.getByRole("link", { name: "Сравнить результаты" });
  const latest = main.locator(`a[href="${newer}"]`);
  await expect(latest).toBeVisible();
  await expect(compare).toHaveCount(0);
  await page.setViewportSize({ width: 1024, height: 400 });
  await expect(main.getByText("Сопоставимые показатели не изменились.")).toBeVisible();
  await compare.click();
  await expect(page).toHaveURL(newer + "/summary#exercise-33-2");
  const table = main.getByRole("table", { name: "Бег" });
  await expect(table.getByRole("columnheader", { name: "Разница" })).toBeInViewport();

  await page.route("**" + paths[1], (route) => route.fulfill({ status: 503 }));
  const failed = page.waitForResponse("**" + paths[1]);
  await page.goto(history);
  expect((await failed).status()).toBe(503);
  await expect(compare).toHaveCount(0);
  await expect(latest).toBeVisible();
  await expect(main.locator(`a[href="${older}"]`)).toBeVisible();
  await main.getByRole("link", { name: "Назад к упражнениям" }).click();
  await expect(page).toHaveURL("/app/exercises");
  await deleteCompletedWorkouts(page, paths);
});

test.describe("completed workouts alongside a plan", () => {
  // Today in UTC+14 is still a valid future date for the plan creator in UTC-12.
  test.use({ timezoneId: "Pacific/Kiritimati" });

  for (const width of [390, 1280]) {
    test(`keeps goals and previous results separate at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      const date = new Date(Date.now() + 14 * 3600_000).toISOString().slice(0, 10);
      const record = await completedWorkout(page, "2024-12-15", "Зал", "");
      const { path, headers } = await createPlan(page, date, "Грудь и кардио");
      const start = await page.request.post(path + "/start", {
        headers,
        data: { version: 1, utcOffsetMinutes: 840 },
      });
      expect(start.status()).toBe(201);
      const { id } = await start.json();
      await page.goto("/app/workouts/new");
      const list = page.getByRole("list", { name: "Упражнения" });
      await expect(list.getByLabel(/^Вес, кг, подход 1/)).toHaveAccessibleDescription(
        "План 60 × 12 15 дек 62,75 × 12",
      );
      await expect(list.getByLabel(/^Повторения, подход 2/)).toHaveAccessibleDescription(
        "План 70 × 10 15 дек —",
      );
      await expect(list.getByLabel(/^Время, мин/)).toHaveAccessibleDescription(
        "План · 20 мин · 3 км 15 декабря · 20 мин · 3 км",
      );
      for (const field of await list.getByRole("textbox").all())
        await expect(field).toHaveValue("");
      const previous = list.getByRole("button", { name: /Подставить 62,75 × 12/ });
      await expect(list.getByRole("button", { name: /Подставить .*подход/ })).toHaveCount(1);
      await expect(previous).toBeEnabled();
      await previous.press("Enter");
      const weight = list.getByLabel(/^Вес, кг, подход 1/);
      await expect(weight).toHaveValue("62,75");
      expect(await weight.evaluate((input) => input.scrollWidth <= input.clientWidth)).toBe(true);
      const reps = list.getByLabel(/^Повторения, подход 1/);
      await expect(reps).toHaveValue("12");
      await expect(list.getByLabel(/^Повторения, подход 2/)).toHaveValue("");
      await expect(list.getByRole("checkbox", { checked: true })).toHaveCount(0);
      await reps.fill("8");
      await reps.blur();
      await list.getByRole("button", { name: /Подставить .*20 мин · 3 км/ }).click();
      await expect(list.getByLabel(/^Время, мин/)).toHaveValue("20");
      const distance = list.getByLabel(/^Дистанция, км/);
      await expect(distance).toHaveValue("3");
      await expect(page.getByRole("button", { name: "Отметить бег выполненным" })).toBeVisible();
      await distance.fill("3,2");
      await distance.blur();
      await expect(page.getByText("Изменения сохранены")).toBeVisible();
      await page.reload();
      await expect(weight).toHaveValue("62,75");
      await expect(reps).toHaveValue("8");
      await expect(list.getByLabel(/^Время, мин/)).toHaveValue("20");
      await expect(distance).toHaveValue("3,2");
      await expect(list.getByRole("button", { name: /Снять отметку выполнения/ })).toHaveCount(0);
      await expect(previous).toBeVisible();
      await expect(list.getByRole("checkbox", { checked: true })).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      const { version } = await (await page.request.get(activeWorkout)).json();
      const cancel = await page.request.put(`/api/v1/workouts/${id}/cancellation`, {
        headers,
        data: { version },
      });
      expect(cancel.status()).toBe(204);
      expect((await page.request.delete(path + "?version=2", { headers })).status()).toBe(204);
      await deleteCompletedWorkouts(page, [summaryApiPath(record)]);
    });
  }

  test("updates both months after moves and keeps the plan ring after the last deletion", async ({
    page,
  }) => {
    const now = new Date();
    await page.clock.setFixedTime(now);
    const today = new Date(now.getTime() + 14 * 3600_000);
    const source = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 1, 15));
    const sourceDate = source.toISOString().slice(0, 10);
    const date = today.toISOString().slice(0, 10);
    const plan = "Растяжка";
    const { path, headers } = await createPlan(page, date, plan);
    const morning = await completedWorkout(page, sourceDate, "Утро", "");
    const evening = await completedWorkout(page, sourceDate, "Вечер", "");

    const main = page.getByRole("main");
    const selected = main.getByRole("button", { pressed: true });
    const fullDate = new Intl.DateTimeFormat("ru-RU", { dateStyle: "full", timeZone: "UTC" });
    async function checkDay(day: Date, label: string, total: string, names: string[]) {
      await expect(selected).toHaveAccessibleName(`${fullDate.format(day)}, ${label}`);
      await expect(selected).toHaveAttribute("data-marked", String(names.some((n) => n !== plan)));
      await expect(selected).toHaveAttribute("data-planned", String(names.includes(plan)));
      await expect(main.getByRole("status").getByText(total, { exact: true })).toBeVisible();
      await expect(main.getByRole("listitem").locator("strong")).toHaveText(names);
    }

    async function openSource() {
      await main.getByRole("button", { name: "Предыдущий месяц" }).click();
      await main.getByRole("button", { name: /, 15 / }).click();
    }

    async function moveToToday(record: string) {
      await main.locator(`a[href="${record}"]`).click();
      await main.getByRole("link", { name: "Изменить", exact: true }).click();
      await main.getByLabel("Дата тренировки").fill(date);
      await main.getByRole("button", { name: "Сохранить изменения" }).click();
      await expect(page).toHaveURL(record);
      await main.getByRole("link", { name: "Календарь" }).click();
    }

    async function remove(record: string) {
      await main.locator(`a[href="${record}"]`).click();
      await main.getByRole("button", { name: "Удалить", exact: true }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Удалить тренировку" }).click();
    }

    await page.goto("/app/calendar");
    await checkDay(today, "1 план", "1 план", [plan]);
    await openSource();
    await checkDay(source, "завершено 2 занятия", "2 занятия", ["Утро", "Вечер"]);

    await moveToToday(morning);
    await checkDay(today, "завершено 1 занятие, 1 план", "1 занятие · 1 план", [plan, "Утро"]);
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(selected).toHaveCSS("background-color", "rgb(36, 107, 84)");
    await expect(selected).toHaveCSS("color", "rgb(255, 255, 255)");
    const markers = await selected.evaluate((day) => [
      getComputedStyle(day, "::after").backgroundColor,
      getComputedStyle(day, "::before").borderColor,
    ]);
    expect(markers).toEqual(["rgb(255, 255, 255)", "rgb(255, 255, 255)"]);
    await page.emulateMedia({ colorScheme: "light" });
    await expect(selected).toHaveCSS("background-color", "rgb(20, 61, 53)");
    await openSource();
    await checkDay(source, "завершено 1 занятие", "1 занятие", ["Вечер"]);

    await moveToToday(evening);
    await checkDay(today, "завершено 2 занятия, 1 план", "2 занятия · 1 план", [
      plan,
      "Утро",
      "Вечер",
    ]);
    await page.getByRole("link", { name: "Главная" }).click();
    const week = main.getByRole("region", { name: "Текущая неделя" });
    for (const width of [320, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      await expect(week.getByRole("heading")).toHaveText("2 занятия · 1 план");
      const current = week.locator('time[aria-current="date"]');
      await expect(current).toHaveAttribute("datetime", date);
      await expect(current).toHaveAttribute("aria-label", /завершено 2 занятия, 1 план/);
      await expect(current).toHaveAttribute("data-marked", "true");
      await expect(current).toHaveAttribute("data-planned", "true");
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
    await week.getByRole("link", { name: "Открыть календарь" }).click();
    await openSource();
    await checkDay(source, "нет тренировок", "Нет тренировок", []);
    await main.getByRole("button", { name: "Сегодня" }).click();

    await remove(morning);
    await checkDay(today, "завершено 1 занятие, 1 план", "1 занятие · 1 план", [plan, "Вечер"]);
    await remove(evening);
    await checkDay(today, "1 план", "1 план", [plan]);
    expect((await page.request.delete(path + "?version=1", { headers })).status()).toBe(204);
  });
});

const activeWorkout = "/api/v1/workouts/active";

async function expectNoActiveWorkout(page: Page) {
  expect((await page.request.get(activeWorkout)).status()).toBe(204);
}

test("previous results share the normal autosave delay", async ({ page }) => {
  await page.clock.install();
  const { source } = await startRepeat(page, 390);
  const requests = observeWorkoutRequests(page);
  await page.clock.pauseAt(new Date(Date.now() + 60_000));
  await page.getByRole("button", { name: /Подставить 62,75 × 12/ }).click();
  await page.clock.fastForward(350);
  await page.getByRole("button", { name: /Подставить .*20 мин/ }).click();
  await page.clock.fastForward(699);
  await expect(page.getByText("Не сохранено", { exact: true })).toBeVisible();
  expect(requests).toEqual([]);
  await page.clock.fastForward(1);
  await expect(page.getByText("Изменения сохранены")).toBeVisible();
  expect(requests).toEqual([expect.stringMatching(/^PUT .*\/exercises$/)]);
  await page.clock.resume();
  await cancelRepeat(page, 390);
  await deleteCompletedWorkouts(page, [source]);
});

test("previous results without weight or distance clear only those optional fields", async ({
  page,
}) => {
  const { source } = await startRepeat(page, 320, { weightGrams: null, distanceMeters: null });
  const list = page.getByRole("list", { name: "Упражнения" });
  const weight = list.getByLabel(/^Вес, кг, подход 1/);
  const distance = list.getByLabel(/^Дистанция, км/);
  await weight.fill("70");
  await distance.fill("4");
  await list.getByRole("button", { name: /Подставить — × 12/ }).click();
  await expect(weight).toHaveValue("");
  await expect(list.getByLabel(/^Повторения, подход 1/)).toHaveValue("12");
  await expect(distance).toHaveValue("4");
  await list.getByRole("button", { name: /Подставить .*20 мин/ }).click();
  await expect(list.getByLabel(/^Время, мин/)).toHaveValue("20");
  await expect(distance).toHaveValue("");
  await expect(page.getByRole("button", { name: "Отметить бег выполненным" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await cancelRepeat(page, 320);
  await deleteCompletedWorkouts(page, [source]);
});

async function startRepeat(page: Page, width: number, results?: PreviousResults) {
  await page.setViewportSize({ width, height: 844 });
  const record = await completedWorkout(page, "2024-12-15", "Грудь и кардио", "", results);
  const source = summaryApiPath(record);
  const original = await (await page.request.get(source)).json();
  await page.goto(record);
  const main = page.getByRole("main");
  await main.getByRole("button", { name: "Повторить тренировку" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Начать сегодня" }).click();
  await expect(main.getByText("По записи от 15 декабря")).toBeVisible();
  return { source, original, main };
}

async function cancelRepeat(page: Page, width: number) {
  const main = page.getByRole("main");
  if (width < 1024) await main.getByRole("button", { name: "Название, дата и заметки" }).click();
  await main.getByRole("button", { name: "Отменить тренировку" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Отменить тренировку" }).click();
  await expect(page).toHaveURL("/app");
}

function observeWorkoutRequests(page: Page) {
  const requests: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (!path.startsWith("/api/v1/workouts")) return;
    if (path === activeWorkout || request.method() !== "GET") {
      requests.push(request.method() + " " + path);
    }
  });
  return requests;
}

for (const width of [390, 1280]) {
  test(`restore and retry a failed repeat save at ${width}px`, async ({ page, context }) => {
    const { source, original } = await startRepeat(page, width);
    const repeat = await (await page.request.get(activeWorkout)).json();
    const exercises = `/api/v1/workouts/${repeat.id}/exercises`;
    const requests = observeWorkoutRequests(page);
    await page.route("**" + exercises, (route) => route.abort());
    const weight = page.getByLabel(/^Вес, кг, подход 1/);
    await weight.fill("65,5");
    await weight.blur();
    await expect(page.getByRole("main").getByRole("alert")).toContainText(
      "Правки сохранены на устройстве",
    );
    await page.getByLabel(/^Повторения, подход 1/).fill("10");
    await page.getByRole("checkbox").check();
    await page.getByLabel(/^Время, мин/).fill("25");
    await page.getByLabel(/^Дистанция, км/).fill("4,5");
    await page.getByRole("button", { name: "Отметить бег выполненным" }).click();
    await page.close();
    expect(requests).toEqual(["PUT " + exercises]);

    const back = await context.newPage();
    await back.setViewportSize({ width, height: 844 });
    const resumed = observeWorkoutRequests(back);
    await back.route("**" + exercises, (route) => route.abort(), { times: 1 });
    await back.goto("/app/workouts/new");
    const main = back.getByRole("main");
    const list = main.getByRole("list", { name: "Упражнения" });
    const reps = list.getByLabel(/^Повторения, подход 1/);
    const distance = list.getByLabel(/^Дистанция, км/);
    const error = main.getByRole("alert");
    await expect(main.getByText("Тренировка восстановлена", { exact: true })).toBeVisible();
    await expect(error).toContainText("Правки сохранены на устройстве");
    await expect(main.getByText("По записи от 15 декабря")).toBeVisible();
    await expect(list.getByLabel(/^Вес, кг, подход 1/)).toHaveValue("65,5");
    await expect(reps).toHaveValue("10");
    await expect(reps).toHaveAccessibleDescription("15 дек 62,75 × 12");
    await expect(list.getByRole("checkbox")).toBeChecked();
    await expect(list.getByLabel(/^Время, мин/)).toHaveValue("25");
    await expect(distance).toHaveValue("4,5");
    await expect(distance).toHaveAccessibleDescription("15 декабря · 20 мин · 3 км");
    await expect(
      list.getByRole("button", { name: /Снять отметку выполнения «Бег»/ }),
    ).toBeVisible();
    expect(resumed).toEqual(["GET " + activeWorkout, "PUT " + exercises]);

    await reps.fill("11");
    await main.getByRole("button", { name: "Повторить", exact: true }).click();
    await expect(main.getByText("Изменения сохранены")).toBeVisible();
    await expect(error).toHaveCount(0);
    expect(await (await back.request.get(activeWorkout)).json()).toMatchObject({
      id: repeat.id,
      version: repeat.version + 1,
      sourceWorkout: repeat.sourceWorkout,
      exercises: [
        { sets: [{ weightGrams: 65500, reps: 11, completed: true }] },
        { cardio: { durationMinutes: 25, distanceMeters: 4500, completed: true } },
      ],
    });
    await back.reload();
    await expect(reps).toBeEnabled();
    await expect(main.getByText("Тренировка восстановлена")).toHaveCount(0);
    expect(resumed).toEqual([
      "GET " + activeWorkout,
      "PUT " + exercises,
      "GET " + activeWorkout,
      "PUT " + exercises,
    ]);
    expect(await (await back.request.get(source)).json()).toEqual(original);
    await cancelRepeat(back, width);
    await deleteCompletedWorkouts(back, [source]);
  });

  test(`retry a repeat after losing the save response at ${width}px`, async ({ page }) => {
    const { source, original, main } = await startRepeat(page, width);
    const repeat = await (await page.request.get(activeWorkout)).json();
    const exercises = `/api/v1/workouts/${repeat.id}/exercises`;
    const requests = observeWorkoutRequests(page);
    await page.route("**" + exercises, async (route) => {
      expect((await route.fetch()).status()).toBe(200);
      await route.abort();
    });
    const reps = main.getByLabel(/^Повторения, подход 1/);
    await reps.fill("9");
    await reps.blur();
    await expect(main.getByRole("alert")).toContainText("Правки сохранены на устройстве");
    await main.getByRole("button", { name: "Повторить", exact: true }).click();
    await expect(main.getByText("Изменения сохранены")).toBeVisible();
    await expect(main.getByRole("alert")).toHaveCount(0);
    await page.reload();
    await expect(reps).toBeEnabled();
    await expect(reps).toHaveValue("9");
    await expect(main.getByText("Тренировка восстановлена")).toHaveCount(0);
    expect(requests).toEqual(["PUT " + exercises, "GET " + activeWorkout]);
    expect(await (await page.request.get(source)).json()).toEqual(original);
    await cancelRepeat(page, width);
    await deleteCompletedWorkouts(page, [source]);
  });

  test(`extend a repeat with new sets and exercises at ${width}px`, async ({ page }) => {
    const { source, original, main } = await startRepeat(page, width);
    const list = main.getByRole("list", { name: "Упражнения" });
    const more = main.getByRole("link", { name: "Добавить упражнение" });
    const saved = main.getByText("Изменения сохранены");
    const missing = list.getByText("Нет данных для сравнения", { exact: true });
    async function expectVisibleHint() {
      await expect(missing).toBeInViewport({ ratio: 1 });
      if (width < 1024) {
        const hint = (await missing.boundingBox())!;
        expect(hint.y + hint.height).toBeLessThan((await more.boundingBox())!.y);
      }
    }
    await list.getByRole("button", { name: /Добавить подход/ }).click();
    await expect(list.getByLabel(/^Повторения, подход 2/)).toHaveAccessibleDescription("15 дек —");
    await expect(saved).toBeVisible();
    await expect(missing).toHaveCount(0);

    await more.click();
    const pending = Promise.withResolvers<void>();
    await page.route(
      "**/workouts/*/exercises",
      async (route) => {
        await pending.promise;
        await route.continue();
      },
      { times: 1 },
    );
    await addExercise(page, "Жим гантелей лёжа");
    const press = list.getByRole("listitem").filter({ hasText: "Жим гантелей лёжа" });
    await expect(press.getByRole("checkbox")).toHaveCount(3);
    await expect(missing).toHaveCount(0);
    pending.resolve();
    await expectVisibleHint();
    await expect(press.getByText("Ранее")).toBeVisible();
    await expect(press.getByText("—", { exact: true })).toHaveCount(3);
    const enter = main.getByRole("button", { name: "Ввести подход 1" });
    await expect(enter).toHaveAccessibleDescription("«Жим гантелей лёжа», позиция 3");
    await enter.click();
    const weight = press.getByLabel(/^Вес, кг, подход 1/);
    await expect(weight).toBeFocused();
    await expect(weight).toHaveAccessibleDescription("Нет данных для сравнения");
    await weight.fill("20");
    await press.getByLabel(/^Повторения, подход 1/).fill("8");
    await main.getByRole("button", { name: "Отметить подход 1" }).click();
    await expect(missing).toHaveCount(0);
    await press.getByRole("button", { name: /Добавить подход/ }).click();
    await expect(press.getByLabel(/^Вес, кг, подход 4/)).toBeFocused();
    await expect(press.getByText("—", { exact: true })).toHaveCount(4);
    await more.click();
    await addExercise(page, "Плавание");
    await expectVisibleHint();
    await main.getByRole("button", { name: "Ввести время" }).click();
    const minutes = list.getByLabel(/^Время, мин, «Плавание»/);
    await expect(minutes).toBeFocused();
    await minutes.fill("15");
    await main.getByRole("button", { name: "Отметить «Плавание»" }).click();
    await expect(missing).toHaveCount(0);
    await expect(saved).toBeVisible();
    await page.reload();
    await expect(main.getByText("По записи от 15 декабря")).toBeVisible();
    await expect(list.getByLabel(/^Повторения, подход 1 «Жим штанги/)).toHaveAccessibleDescription(
      "15 дек 62,75 × 12",
    );
    await expect(weight).toHaveValue("20");
    await expect(press.getByRole("checkbox", { checked: true })).toHaveCount(1);
    await expect(main.getByRole("progressbar")).toHaveAttribute(
      "aria-valuetext",
      "Выполнено 1 из 6 подходов",
    );
    await expect(minutes).toHaveValue("15");
    await expect(missing).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);

    // A replacement block gets its own history even if the original block was removed.
    await list.getByRole("button", { name: /Действия упражнения «Бег»/ }).click();
    await list.getByRole("button", { name: "Убрать из тренировки «Бег»" }).click();
    await more.click();
    await addExercise(page, "Бег");
    await expect(list.getByLabel(/^Время, мин, «Бег»/)).toHaveAccessibleDescription(
      "15 декабря · 20 мин · 3 км",
    );
    await expect(missing).toHaveCount(0);

    await main.getByRole("button", { name: "Завершить тренировку" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Завершить тренировку" }).click();
    await expect(page).toHaveURL(/\/workouts\/\d+\/summary$/);
    await expect(main.getByRole("cell")).toHaveText(["20", "8"]);
    await expect(main.getByText("15 минут", { exact: true })).toBeVisible();
    expect(await (await page.request.get(source)).json()).toEqual(original);
    await deleteCompletedWorkouts(page, [
      source,
      new URL(page.url()).pathname.replace("/app/", "/api/v1/"),
    ]);
  });

  test(`repeat a selected workout from the calendar and its record at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    const today = new Date(Date.now() + 3 * 3600_000);
    const date = new Date(
      Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 1, width === 390 ? 12 : 13),
    );
    const key = date.toISOString().slice(0, 10);
    const day = date.toLocaleDateString("ru-RU", {
      day: "numeric",
      month: "long",
      timeZone: "UTC",
    });
    const other = await completedWorkout(page, key, "Утро", "");
    const record = await completedWorkout(page, key, "Вечер", "Старая заметка");
    const api = record.replace("/app/", "/api/v1/");
    const original = await (await page.request.get(api + "/summary")).json();
    await page.goto("/app/calendar");
    const main = page.getByRole("main");
    await main.getByRole("button", { name: "Предыдущий месяц" }).click();
    await main.getByRole("button", { name: new RegExp(day + ".*завершено 2 занятия") }).click();
    const repeat = main.getByRole("button", { name: "Повторить тренировку", exact: true });
    await expect(repeat).toHaveCount(2);
    const selected = main
      .getByRole("listitem")
      .filter({ hasText: "Вечер" })
      .getByRole("button", { name: "Повторить тренировку" });
    const dialog = page.getByRole("dialog", { name: "Повторить тренировку?" });
    const confirm = dialog.getByRole("button", { name: "Начать сегодня" });
    await selected.press("Enter");
    await expect(dialog).toHaveAccessibleDescription(
      /«Вечер» от .*Скопируются упражнения и структура подходов/,
    );
    await expect(confirm).toBeInViewport({ ratio: 1 });
    await page.keyboard.press("Escape");
    await expect(selected).toBeFocused();
    expect((await page.request.get("/api/v1/workouts/active")).status()).toBe(204);

    const attempts: number[] = [];
    const routePath = "**" + api + "/repeat";
    await page.route(routePath, async (route) => {
      expect(route.request().postDataJSON()).toEqual({
        version: original.version,
        utcOffsetMinutes: 180,
      });
      const response = await route.fetch();
      attempts.push(response.status());
      if (attempts.length === 1) await route.abort();
      else await route.fulfill({ response });
    });
    await selected.click();
    await confirm.dblclick();
    await expect(dialog.getByRole("alert")).toContainText("Не удалось начать");
    await dialog.getByRole("button", { name: "Повторить", exact: true }).click();
    await expect(page).toHaveURL("/app/workouts/new");
    expect(attempts).toEqual([201, 200]);
    await page.unroute(routePath);
    const hint = main.getByText("По записи от " + day, { exact: true });
    await expect(hint).toBeVisible();
    await expect(main.getByRole("heading", { name: "Вечер" })).toBeVisible();
    await expect(main.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "0");
    const list = main.getByRole("list", { name: "Упражнения" });
    await expect(list.locator("strong")).toHaveText(["Жим штанги лёжа", "Бег"]);
    await expect(list.getByRole("textbox")).toHaveCount(4);
    for (const field of await list.getByRole("textbox").all()) await expect(field).toHaveValue("");
    await expect(list.getByRole("checkbox", { checked: true })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    const active = await (await page.request.get("/api/v1/workouts/active")).json();
    expect(active.date).toBe(today.toISOString().slice(0, 10));
    expect(active.notes).toBe("");
    expect(active.sourceWorkout).toEqual({ id: original.id, version: original.version, date: key });
    const reps = list.getByLabel(/^Повторения, подход 1/);
    const shortDay = date
      .toLocaleDateString("ru-RU", {
        day: "numeric",
        month: "short",
        timeZone: "UTC",
      })
      .replace(/\.$/, "");
    await expect(reps).toHaveAccessibleDescription(shortDay + " 62,75 × 12");
    await expect(list.getByLabel(/^Дистанция, км/)).toHaveAccessibleDescription(
      day + " · 20 мин · 3 км",
    );
    await reps.fill("11");
    await expect(main.getByText("Изменения сохранены")).toBeVisible();
    await page.reload();
    await expect(hint).toBeVisible();
    await expect(reps).toHaveValue("11");
    await expect(reps).toHaveAccessibleDescription(shortDay + " 62,75 × 12");
    await page.goto(other);
    await repeat.click();
    await confirm.click();
    await expect(dialog.getByRole("alert")).toContainText("Уже идёт другая тренировка");
    await dialog.getByRole("link", { name: "Продолжить тренировку" }).click();
    await expect(reps).toHaveValue("11");
    await cancelRepeat(page, width);
    expect(await (await page.request.get(api + "/summary")).json()).toEqual(original);

    await page.goto(record);
    await repeat.click();
    await expect(dialog).toContainText("«Вечер» от " + day);
    await confirm.click();
    await expect(hint).toBeVisible();
    await reps.fill("14");
    await list.getByRole("checkbox").check();
    await list.getByLabel(/^Время, мин/).fill("20");
    await list.getByLabel(/^Дистанция, км/).fill("3,2");
    await main.getByRole("button", { name: "Отметить бег выполненным" }).click();
    await main.getByRole("button", { name: "Завершить тренировку" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Завершить тренировку" }).click();
    await expect(page).toHaveURL(/\/workouts\/\d+\/summary$/);
    const summaryPath = new URL(page.url()).pathname.replace("/app/", "/api/v1/");
    expect(summaryPath).not.toBe(api + "/summary");
    const bench = main.getByRole("table", { name: "Жим штанги лёжа" });
    const run = main.getByRole("table", { name: "Бег" });
    await expect(bench.locator("time")).toHaveCount(2);
    await expect(bench.locator("time").first()).toHaveAttribute("datetime", key);
    await expect(bench.locator("time").last()).toHaveAttribute("datetime", active.date);
    await expect(bench.getByRole("cell", { name: "62,75 × 12" })).toBeVisible();
    await expect(bench.getByRole("cell", { name: "— × 14" })).toBeVisible();
    await expect(bench.getByRole("cell", { name: "+2 повтора" })).toBeVisible();
    await expect(bench.getByText("Рекорд по повторениям")).toBeVisible();
    await expect(bench.getByText("12 → 14")).toBeVisible();
    await expect(bench.getByText("Рекорд по весу")).toHaveCount(0);
    const records = main.locator("details").filter({ hasText: "Личные рекорды" });
    await records.locator("summary").click();
    await expect(records.getByText("Подход № 1")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await records.locator("summary").click();
    await expect(run.getByRole("cell", { name: "20 мин" })).toHaveCount(2);
    await expect(run.getByRole("cell", { name: "Без изменений" })).toBeVisible();
    await expect(run.getByRole("cell", { name: "+0,2 км" })).toBeVisible();
    const changes = main.getByText(
      "В первом подходе вы сделали на 2 повтора больше. За 20 минут пробежали на 200 м дальше.",
      { exact: true },
    );
    await expect(main.getByRole("heading", { name: "Что изменилось" })).toBeVisible();
    await expect(changes).toBeVisible();
    await page.reload();
    await expect(main.getByRole("status")).toHaveText("Сохранено");
    await expect(run.getByRole("cell", { name: "+0,2 км" })).toBeVisible();
    await expect(changes).toBeVisible();
    const calendar = main.getByRole("link", { name: "Открыть календарь" });
    const home = main.getByRole("link", { name: "На главную" });
    for (const screen of width === 390 ? [320, 390] : [1024, 1280]) {
      await page.setViewportSize({ width: screen, height: 844 });
      await expect(calendar).toBeVisible();
      await expect(home).toHaveCount(screen >= 1024 ? 1 : 0);
      const table = (await run.boundingBox())!;
      const text = (await changes.boundingBox())!;
      if (screen < 1024) expect(text.y).toBeGreaterThan(table.y + table.height);
      else expect(text.x).toBeGreaterThan(table.x + table.width);
      expect(text.y + text.height).toBeLessThan((await calendar.boundingBox())!.y);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(screen);
    }
    if (width >= 1024) {
      await home.click();
      await expect(page).toHaveURL("/app");
      await page.goBack();
      await expect(changes).toBeVisible();
    }
    await calendar.click();
    await expect(page).toHaveURL("/app/calendar");
    await expect(main.getByRole("link", { name: /Вечер/ })).toBeVisible();
    expect(await (await page.request.get(api + "/summary")).json()).toEqual(original);
    await deleteCompletedWorkouts(page, [api + "/summary", summaryApiPath(other)]);
    if (width >= 1024) {
      await page.goto("/app/exercises/18/history");
      await expect(main.getByRole("listitem")).toHaveCount(1);
      await expect(
        main.getByText("В первом подходе вы сделали на 2 повтора больше."),
      ).toBeVisible();
      await main.getByRole("link", { name: "Сравнить результаты" }).click();
      await expect(bench.getByRole("cell", { name: "+2 повтора" })).toBeVisible();
      await expect(bench.getByText("Рекорд по повторениям")).toHaveCount(0);
    }
    await deleteCompletedWorkouts(page, [summaryPath]);
  });
}

test("opens the updated record when a repeat from a past month is stale", async ({
  page,
  context,
}) => {
  const record = await completedWorkout(page, "2017-05-01", "Вечер", "");
  await page.clock.setFixedTime(new Date("2017-06-02T10:00:00Z"));
  await page.goto("/app/calendar");
  await page.getByRole("button", { name: "Предыдущий месяц" }).click();
  await page
    .getByRole("button", { name: /1 мая 2017.*завершено 1 занятие/ })
    .first()
    .click();
  await page.getByRole("button", { name: "Повторить тренировку" }).click();
  const other = await context.newPage();
  await other.goto(record + "/edit");
  await other.getByRole("textbox", { name: "Название", exact: true }).fill("Бег вечером");
  await other.getByRole("button", { name: "Сохранить изменения" }).click();
  await expect(other).toHaveURL(record);
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Начать сегодня" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Запись изменилась");
  await dialog.getByText("Загрузить актуальную версию").click();
  await expect(page).toHaveURL(record);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Бег вечером");
  expect((await page.request.get("/api/v1/workouts/active")).status()).toBe(204);
});

test("opens each completed workout and returns to its day across months and reloads", async ({
  page,
}) => {
  const first = await completedWorkout(page, "2022-12-15", "Утро", "");
  const notes = "Лёгкий бег после жима\n" + "Я".repeat(1900);
  const second = await completedWorkout(page, "2022-12-15", "Вечер " + "Ш".repeat(94), notes);

  await page.clock.setFixedTime(new Date("2023-01-02T10:00:00Z"));
  await page.goto("/app/calendar");
  const main = page.getByRole("main");
  await main.getByRole("button", { name: "Предыдущий месяц" }).click();
  const day = main.getByRole("button", { name: /15 декабря 2022.*завершено 2 занятия/ });
  await day.click();
  await main.getByRole("link", { name: /Вечер/ }).click();
  await expect(page).toHaveURL(second);
  await expect(main.locator("time:visible")).toHaveText("15 декабря 2022");
  await expect(main.locator("summary").filter({ hasText: "Личные рекорды" })).toContainText(
    "Без изменений",
  );
  await expect(main.getByRole("cell")).toHaveText(["62,75", "12"]);
  const run = main.getByRole("region", { name: "Бег" });
  await expect(run).toContainText("20 минут");
  await expect(run).toContainText("3 км");
  const text = main.getByRole("complementary", { name: "Заметки" }).locator("p");
  await expect(text).toHaveText(notes);
  const back = main.getByRole("link", { name: "Календарь" });
  for (const width of [320, 390, 1024, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(back).toBeInViewport();
    const box = (await run.boundingBox())!;
    const note = (await text.boundingBox())!;
    if (width < 1024) expect(note.y).toBeGreaterThan(box.y + box.height);
    else expect(note.x).toBeGreaterThan(box.x + box.width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
  await back.click();
  await expect(day).toHaveAttribute("aria-pressed", "true");
  await main.getByRole("link", { name: /Утро/ }).click();
  await expect(page).toHaveURL(first);
  await page.reload();
  await expect(main.getByRole("heading", { name: "Утро" })).toBeVisible();
  await expect(main.getByRole("complementary")).toHaveCount(0);
  await back.click();
  await expect(day).toHaveAttribute("aria-pressed", "true");
});

test("confirms deletion of a completed workout and keeps the day marked until its last record", async ({
  page,
}) => {
  const record = await completedWorkout(page, "2019-12-15", "Грудь и кардио", "");
  const longName = "Ш".repeat(100);
  await completedWorkout(page, "2019-12-15", longName, "");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(record);
  const main = page.getByRole("main");
  const open = main.getByRole("button", { name: "Удалить", exact: true });
  const dialog = page.getByRole("dialog", { name: "Удалить тренировку?" });
  const confirm = dialog.getByRole("button", { name: "Удалить тренировку" });
  const keep = dialog.getByRole("button", { name: "Оставить запись" });
  const selected = main.getByRole("button", { pressed: true });
  let deletes = 0;
  page.on("request", (req) => {
    if (req.method() === "DELETE") deletes++;
  });
  await open.click();
  await expect(dialog).toHaveAccessibleDescription(
    "Запись «Грудь и кардио» за 15 декабря исчезнет из календаря и истории упражнений.",
  );
  await keep.click();
  await expect(open).toBeFocused();
  await open.click();
  await page.keyboard.press("Escape");
  await expect(open).toBeFocused();
  expect(deletes).toBe(0);

  const path = "**/api/v1/workouts/*/summary?version=*";
  const pending = Promise.withResolvers<void>();
  await page.route(
    path,
    async (route) => {
      await pending.promise;
      await route.abort();
    },
    { times: 1 },
  );
  await open.click();
  await confirm.click({ clickCount: 2 });
  await expect(dialog.getByRole("button", { name: "Удаляем…" })).toBeDisabled();
  await expect(keep).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  pending.resolve();
  await expect(dialog.getByRole("alert")).toContainText("Не удалось подтвердить удаление");
  expect(deletes).toBe(1);
  await dialog.getByRole("button", { name: "Повторить" }).click();
  await expect(page).toHaveURL("/app/calendar");
  await expect(selected).toHaveAccessibleName(/15 декабря 2019.*завершено 1 занятие/);
  await expect(selected).toHaveAttribute("data-marked", "true");
  await expect(main.getByText("1 занятие", { exact: true })).toBeVisible();
  await expect(main.getByRole("link", { name: /Грудь и кардио/ })).toHaveCount(0);

  await main.getByRole("link", { name: /ШШШ/ }).click();
  await open.click();
  await expect(dialog).toContainText(longName);
  for (const width of [320, 390, 1024, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(keep).toBeInViewport();
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  }
  await page.route(path, async (route) => {
    expect((await route.fetch()).status()).toBe(204);
    await route.abort();
  });
  await confirm.click();
  await expect(selected).toHaveAccessibleName(/15 декабря 2019.*нет тренировок/);
  await expect(selected).toHaveAttribute("data-marked", "false");
  await expect(main.getByText("Нет тренировок", { exact: true })).toBeVisible();
  expect(deletes).toBe(3);
});

test("requires a fresh deletion confirmation after a completed workout changes in another tab", async ({
  page,
  context,
}) => {
  const record = await completedWorkout(page, "2018-05-01", "", "");
  const other = await context.newPage();
  await Promise.all([page.goto(record), other.goto(record + "/edit")]);
  const open = page.getByRole("button", { name: "Удалить", exact: true });
  const dialog = page.getByRole("dialog");
  const confirm = dialog.getByRole("button", { name: "Удалить тренировку" });
  await open.click();
  await expect(dialog).toContainText("Запись «Без названия» за 1 мая");
  const editor = other.getByRole("main");
  const save = editor.getByRole("button", { name: "Сохранить изменения" });
  await expect(save).toBeEnabled();
  await editor.getByRole("textbox", { name: "Название", exact: true }).fill("Ноги");
  await editor.getByLabel("Дата тренировки").fill("2018-05-02");
  await save.click();
  await expect(other).toHaveURL(record);
  await confirm.click();
  await expect(dialog.getByRole("alert")).toContainText("Запись изменили");
  await expect(confirm).toHaveCount(0);
  await dialog.getByRole("button", { name: "Загрузить актуальную версию" }).click();
  await expect(page.getByRole("heading", { name: "Ноги", level: 1 })).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await open.click();
  await expect(dialog).toContainText("Запись «Ноги» за 2 мая");
  await other.getByRole("button", { name: "Удалить", exact: true }).click();
  await other.getByRole("button", { name: "Удалить тренировку" }).click();
  await expect(other).toHaveURL("/app/calendar");
  await confirm.click();
  await expect(dialog.getByRole("alert")).toHaveText("Тренировка больше недоступна.");
  await expect(confirm).toHaveCount(0);
  await dialog.getByRole("link", { name: "Открыть календарь" }).click();
  await expect(page.getByRole("main").getByRole("button", { pressed: true })).toHaveAccessibleName(
    /2 мая 2018.*нет тренировок/,
  );
});

test("edits completed results together, discards local changes and moves the entry across years", async ({
  page,
}) => {
  await completedWorkout(page, "2021-11-14", "Прошлая тренировка", "");
  const record = await completedWorkout(
    page,
    "2021-12-15",
    "Грудь и кардио",
    "Лёгкий бег после жима",
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(record);
  const main = page.getByRole("main");
  const button = (name: string) => main.getByRole("button", { name, exact: true });
  const edit = main.getByRole("link", { name: "Изменить", exact: true });
  const date = main.getByLabel("Дата тренировки");
  const save = button("Сохранить изменения");
  const name = main.getByLabel("Название", { exact: true });
  const changed = main.getByText(
    "После сохранения тренировка переместится в календаре с 15 декабря 2021 на 2 января 2022.",
  );
  let writes = 0;
  page.on("request", (req) => {
    if (req.method() === "PUT" && req.url().endsWith("/summary")) writes++;
  });
  await edit.click();
  await expect(page).toHaveURL(record + "/edit");
  await expect(name).toHaveValue("Грудь и кардио");
  for (const width of [320, 390, 1024, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(save).toBeInViewport();
    await expect(main.getByRole("link", { name: "Отменить правки" })).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await date.fill("9999-12-31");
  await expect(save).toBeDisabled();
  await date.fill("2022-01-02");
  await expect(changed).toBeVisible();
  await date.fill("2021-12-15");
  await expect(changed).toHaveCount(0);
  await name.fill("Отмена");
  await main.getByRole("region", { name: "Бег" }).getByRole("button").click();
  await main.getByLabel(/^Время, мин/).fill("50");
  await main.getByRole("link", { name: "Отменить правки" }).click();
  await expect(page).toHaveURL(record);
  await expect(main.getByRole("heading", { level: 1 })).toHaveText("Грудь и кардио");
  await expect(main).toContainText("20 минут");
  expect(writes).toBe(0);
  await edit.click();
  await date.fill("2022-01-02");
  await expect(changed).toBeVisible();
  await name.fill("После правки");
  await main.getByLabel("Заметки").fill("Зал\nУтро");
  await main.getByRole("region", { name: "Жим штанги лёжа" }).getByRole("button").click();
  await main.getByLabel(/^Вес, кг/).fill("65,25");
  const reps = main.getByLabel(/^Повторения/);
  await reps.clear();
  await expect(save).toBeDisabled();
  await main.getByRole("button", { name: /^Свернуть результаты/ }).click();
  await expect(main.getByText("Проверьте результаты упражнения.")).toBeVisible();
  await main.getByRole("region", { name: "Жим штанги лёжа" }).getByRole("button").click();
  await reps.fill("11");
  await main.getByRole("region", { name: "Бег" }).getByRole("button").click();
  const duration = main.getByLabel(/^Время, мин/);
  await expect
    .poll(async () => {
      const input = (await duration.boundingBox())!;
      return input.y + input.height <= (await save.boundingBox())!.y;
    })
    .toBe(true);
  await duration.fill("25");
  await main.getByLabel(/^Дистанция, км/).fill("4.125");
  expect(writes).toBe(0);
  await page.route("**/api/v1/workouts/*/summary", (route) => route.abort(), { times: 1 });
  await save.click();
  await expect(main.getByRole("alert")).toContainText("Не удалось подтвердить сохранение");
  await expect(reps).toHaveValue("11");
  await button("Повторить").click();
  await expect(page).toHaveURL(record);
  await expect(main.getByRole("heading", { level: 1 })).toHaveText("После правки");
  await expect(main.locator("time:visible")).toHaveText("2 января 2022");
  await expect(main.getByRole("cell")).toHaveText([
    "65,25",
    "11",
    /Рекорд по весу\s*62,75 → 65,25 кг/,
  ]);
  await edit.click();
  await expect(name).toHaveValue("После правки");
  await date.fill("2021-12-15");
  await main.getByRole("link", { name: "Календарь" }).click();
  await expect(main.getByRole("button", { pressed: true })).toHaveAccessibleName(
    /2 января 2022.*завершено 1 занятие/,
  );
  await main.getByRole("link", { name: /После правки/ }).click();
  await expect(page).toHaveURL(record);
  await expect(main.getByRole("heading", { level: 1 })).toHaveText("После правки");
  await page.reload();
  await expect(main).toContainText("25 минут");
  await expect(main).toContainText("4,125 км");
  await expect(main.getByRole("complementary")).toContainText("Зал Утро");
  await main.getByRole("link", { name: "Календарь" }).click();
  await expect(main.getByRole("button", { pressed: true })).toHaveAccessibleName(
    /2 января 2022.*завершено 1 занятие/,
  );
  await expect(main.getByRole("link", { name: /После правки/ })).toHaveCount(1);
  await expect(main.getByText("1 занятие", { exact: true })).toBeVisible();
  await button("Предыдущий месяц").click();
  await expect(
    main.getByRole("button", { name: /15 декабря 2021.*нет тренировок/ }),
  ).toHaveAttribute("data-marked", "false");
  await expect(main.getByText("Нет тренировок", { exact: true })).toBeVisible();
});

test("does not overwrite conflicting completed workout edits from another tab", async ({
  page,
  context,
}) => {
  const record = await completedWorkout(page, "2020-05-01", "Вечер", "");
  const other = await context.newPage();
  await Promise.all([page.goto(record + "/edit"), other.goto(record + "/edit")]);
  const save = (tab: Page) => tab.getByRole("button", { name: "Сохранить изменения" });
  const notes = (tab: Page) => tab.getByRole("textbox", { name: "Заметки" });
  await expect(save(page)).toBeEnabled();
  await expect(save(other)).toBeEnabled();
  await notes(page).fill("Мои правки");
  await notes(other).fill("Другая вкладка");
  await save(other).click();
  await expect(other).toHaveURL(record);
  await save(page).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Запись изменили");
  await expect(notes(page)).toHaveValue("Мои правки");
  await expect(page.getByRole("link", { name: "Отменить правки" })).toHaveAttribute("href", record);
  await page.getByRole("button", { name: "Загрузить актуальную версию" }).click();
  await expect(notes(page)).toHaveValue("Другая вкладка");
});

for (const width of [390, 1440]) {
  test(`navigates through the diary and browser history at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const link = (name: string) => page.getByRole("link", { name, exact: true });
    const nav = page.getByRole("navigation");

    await page.goto("/");
    await expect(page).toHaveURL("/app");
    await link("Открыть календарь").click();
    await expect(nav.getByRole("link", { name: "Календарь" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await page.goBack();
    await expect(page).toHaveURL("/app");
    await page.goForward();
    await expect(page).toHaveURL("/app/calendar");
    await link("Профиль").click();
    await expect(page).toHaveURL("/app/profile");

    await nav.getByRole("button", { name: /^Начать/ }).click();
    await expect(page).toHaveURL("/app/workouts/new");
    const active = page.getByRole("heading", { name: "Активная тренировка" });
    await expect(active).toBeVisible();
    const started = await page.locator("header time").getAttribute("datetime");
    expect(started).toMatch(/\+03:00$/);
    await link("Открыть каталог").click();
    await expect(page).toHaveURL("/app/exercises?from=workout");
    if (width >= 1024) await expect(nav.getByRole("link", { name: "Продолжить" })).toBeVisible();
    await link(width < 1024 ? "Закрыть и вернуться к тренировке" : "Вернуться к записи").click();
    await link("Свернуть").click();
    await expect(page).toHaveURL("/app");
    await expect(page.getByRole("heading", { name: "Тренировка идёт" })).toBeVisible();
    await expect(page.getByText("Упражнения пока не добавлены")).toBeVisible();
    const starts: string[] = [];
    page.on("request", (request) => {
      if (request.method() === "POST") starts.push(request.url());
    });
    await link("Продолжить тренировку").click();
    await expect(page).toHaveURL("/app/workouts/new");
    await expect(active).toBeVisible();
    await expect(page.locator("header time")).toHaveAttribute("datetime", started!);
    expect(starts).toEqual([]);
    await page.getByRole("button", { name: "Отменить тренировку" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Отменить тренировку" }).click();
    await expect(nav.getByRole("button", { name: /^Начать/ })).toBeEnabled();
  });
}

async function holdPageRequest(page: Page, target: (url: URL) => boolean) {
  const delivery = Promise.withResolvers<void>();
  await page.route(target, async (route) => {
    // Let the router prefetch the layout and hold only the page request.
    if (!route.request().headers()["next-router-prefetch"]) await delivery.promise;
    await route.continue();
  });
  return delivery.resolve;
}

test("the theme button beside the profile switches in one click and remembers the choice", async ({
  page,
}) => {
  const toggle = page.getByRole("button", { name: /^Включить (светлую|тёмную) тему$/ });
  const profile = page.getByRole("link", { name: "Профиль" });
  const body = page.locator("body");
  async function expectBesideProfile() {
    await expect(toggle).toBeInViewport();
    const theme = (await toggle.boundingBox())!;
    const avatar = (await profile.boundingBox())!;
    expect(theme.y + theme.height / 2).toBeCloseTo(avatar.y + avatar.height / 2, 0);
    expect(theme.x + theme.width).toBeLessThanOrEqual(avatar.x);
    expect(avatar.x - theme.x - theme.width).toBeLessThanOrEqual(16);
  }

  await page.setViewportSize({ width: 320, height: 844 });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/app");
  await expectBesideProfile();
  await expect(toggle).toHaveAccessibleName("Включить светлую тему");
  await expect(body).toHaveCSS("background-color", "rgb(12, 23, 21)");
  await toggle.click();
  await expect(body).toHaveCSS("background-color", "rgb(243, 246, 244)");
  await expect(toggle).toHaveAccessibleName("Включить тёмную тему");
  await page.reload();
  await expect(body).toHaveCSS("background-color", "rgb(243, 246, 244)");

  await page.setViewportSize({ width: 1440, height: 900 });
  await expectBesideProfile();
  await profile.click();
  const name = page.getByRole("textbox", { name: "Имя" });
  await name.fill("Саша");
  await page.emulateMedia({ colorScheme: "light" });
  await toggle.click();
  await expect(body).toHaveCSS("background-color", "rgb(12, 23, 21)");
  await expect(name).toHaveValue("Саша");
  await toggle.press("Enter");
  await expect(body).toHaveCSS("background-color", "rgb(243, 246, 244)");
  await toggle.click();
  await page.reload();
  await expect(toggle).toHaveAccessibleName("Включить светлую тему");
  await expect(body).toHaveCSS("background-color", "rgb(12, 23, 21)");
});

test("profile placeholders adapt while the page is loading", async ({ page }) => {
  await page.goto("/app");
  await expect(page.getByRole("region", { name: "Текущая неделя" }).getByRole("time")).toHaveCount(
    7,
  );
  const release = await holdPageRequest(page, (url) => url.pathname === "/app/profile");
  const loading = page.getByRole("status", { name: "Загрузка профиля" });
  try {
    await page.getByRole("link", { name: "Профиль" }).click();
    await expect(loading).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Имя" })).toHaveCount(0);
    for (const width of [390, 1023, 1024, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      const cards = loading.locator('[aria-hidden="true"]:visible');
      await expect(cards).toHaveCount(width < 1024 ? 1 : 2);
      await expect(cards.first().locator("> div")).toHaveCount(3);
      if (width >= 1024) await expect(cards.last().locator("> div")).toHaveCount(2);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
  } finally {
    release();
  }
  await expect(page.locator("dd")).toHaveText(account.email);
  await expect(loading).toHaveCount(0);
});

test("keyboard navigation and the local calendar at a UTC month boundary", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date("2024-02-29T22:30:00Z"));
  await page.goto("/app");
  const week = page.getByRole("region", { name: "Текущая неделя" });
  await expect(week.getByRole("time")).toHaveCount(7);
  await expect(page.locator('time[aria-current="date"]')).toHaveAttribute("datetime", "2024-03-01");

  await page.getByRole("link", { name: "Профиль" }).focus();
  for (const date of ["26 февраля", "27 февраля", "28 февраля", "29 февраля"]) {
    await page.keyboard.press("Tab");
    await expect(week.getByRole("link", { name: new RegExp("^" + date) })).toBeFocused();
  }
  await page.keyboard.press("Enter");
  const selected = page.getByRole("button", { pressed: true });
  await expect(page.getByRole("heading", { name: "Февраль 2024" })).toBeVisible();
  await expect(selected).toHaveText("29");
  await expect(page.getByRole("heading", { name: "29 февраля, четверг" })).toBeVisible();

  await page.getByRole("link", { name: "Главная" }).click();
  const open = week.getByRole("link", { name: "Открыть календарь" });
  await week.getByRole("link", { name: /^3 марта/ }).focus();
  await page.keyboard.press("Tab");
  await expect(open).toBeFocused();
  await expect(open).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Март 2024" })).toBeVisible();
  await expect(page.locator("button[aria-pressed]")).toHaveCount(31);
  await expect(selected).toHaveAttribute("aria-current", "date");
  await expect(selected).toHaveText("1");
  await expect(page.getByRole("heading", { name: "1 марта, пятница" })).toBeVisible();
});

const calendarURL = (url: URL) => url.pathname === "/api/v1/workouts/calendar";
const emptyPlan = {
  id: "2",
  status: "planned",
  name: "",
  notes: "",
  exercises: [],
  version: 1,
  goals: [],
};

test("calendar loads the month and day placeholders in the same layout as the records", async ({
  page,
}) => {
  await page.goto("/app");
  await expect(page.getByRole("region", { name: "Текущая неделя" }).getByRole("time")).toHaveCount(
    7,
  );
  const release = await holdPageRequest(page, (url) => url.pathname === "/app/calendar");
  const loading = page.getByRole("status", { name: "Загрузка календаря" });
  try {
    await page.getByRole("link", { name: "Открыть календарь" }).click();
    await expect(loading).toHaveAttribute("aria-busy", "true");
    const cards = loading.locator('[aria-hidden="true"]:visible');
    await expect(cards).toHaveCount(2);
    for (const width of [320, 390, 1024, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      const month = (await cards.first().boundingBox())!;
      const day = (await cards.last().boundingBox())!;
      if (width < 1024) expect(day.y).toBeGreaterThan(month.y + month.height);
      else expect(day.x).toBeGreaterThan(month.x + month.width);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
  } finally {
    release();
  }
  await expect(page.getByRole("button", { pressed: true })).toBeVisible();
  await expect(loading).toHaveCount(0);
});

test("calendar counts a date-only plan and keeps navigation starts on today", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(new Date("2026-12-18T10:00:00Z"));
  await page.route(calendarURL, (route) =>
    route.fulfill({
      json: {
        month: "2026-12",
        completedCount: 0,
        plannedCount: 1,
        days: [{ date: "2026-12-15", completedCount: 0, plannedCount: 1, workouts: [emptyPlan] }],
      },
    }),
  );
  await page.goto("/app/calendar");
  const main = page.getByRole("main");
  const empty = main.getByText("За этот день нет записей.");
  await expect(empty).toBeVisible();
  await expect(main.getByRole("button", { name: "Начать тренировку" })).toBeVisible();
  await main.getByRole("button", { name: /15 декабря.*1 план/ }).click();
  await expect(main.getByText("Пропущено")).toBeVisible();
  await expect(empty).toHaveCount(0);
  await expect(main.getByRole("button", { name: /Добавить за/ })).toHaveCount(0);
  await main.getByRole("button", { name: /16 декабря 2026/ }).click();
  await expect(empty).toBeVisible();
  await expect(main.getByRole("button", { name: "Добавить за 16 декабря" })).toBeVisible();
  await page.route("**/api/v1/workouts", (route) => route.abort());
  const start = page.waitForRequest("**/api/v1/workouts");
  await page.getByRole("navigation").getByRole("button", { name: "Начать тренировку" }).click();
  expect((await start).postDataJSON()).not.toHaveProperty("date");
});

test("calendar counts every record and announces both kinds on the same day", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-21T10:00:00Z"));
  const plan = {
    id: "1",
    status: "planned",
    version: 1,
    goals: [
      { setCount: 0, durationMinutes: 10 },
      { setCount: 1, durationMinutes: null },
      { setCount: 0, durationMinutes: null },
    ],
    name: "Утреннее занятие",
    notes: "Спокойный темп",
    exercises: ["Бег", "Приседания", "Бег"],
  };
  const mixed = {
    id: "3",
    status: "completed",
    version: 3,
    name: "Грудь и кардио",
    result: { exerciseCount: 2, setCount: 3, durationMinutes: 20, distanceMeters: null },
  };
  const run = {
    id: "4",
    status: "completed",
    version: 3,
    name: "Вечерняя пробежка",
    result: { exerciseCount: 1, setCount: 0, durationMinutes: 25, distanceMeters: 4000 },
  };
  const requests: string[] = [];
  await page.route(calendarURL, async (route) => {
    requests.push(new URL(route.request().url()).search);
    await route.fulfill({
      json: {
        month: "2026-12",
        completedCount: 3,
        plannedCount: 5,
        days: [
          {
            date: "2026-12-18",
            completedCount: 0,
            plannedCount: 1,
            workouts: [{ ...plan, id: "5" }],
          },
          {
            date: "2026-12-19",
            completedCount: 1,
            plannedCount: 0,
            workouts: [{ ...mixed, id: "6" }],
          },
          {
            date: "2026-12-21",
            completedCount: 2,
            plannedCount: 2,
            workouts: [plan, emptyPlan, mixed, run],
          },
          {
            date: "2026-12-22",
            completedCount: 0,
            plannedCount: 2,
            workouts: [
              { ...plan, id: "7", name: "А".repeat(100) },
              { ...emptyPlan, id: "8" },
            ],
          },
        ],
      },
    });
  });
  await page.goto("/app/calendar");
  const main = page.getByRole("main");
  const total = main.getByText("3 занятия · 5 планов", { exact: true });
  const today = main.locator('[aria-current="date"]');
  await expect(total).toBeVisible();
  await expect(today).toHaveAccessibleName(/21 декабря 2026.*завершено 2 занятия, 2 плана/);
  await expect(today).toHaveAttribute("aria-pressed", "true");
  await expect(today).toHaveAttribute("data-marked", "true");
  await expect(today).toHaveAttribute("data-planned", "true");
  const day = main.getByRole("region", { name: "21 декабря, понедельник" });
  await expect(day.getByRole("listitem")).toHaveCount(4);
  await expect(day.getByRole("link", { name: "Запланировать ещё" })).toHaveCount(1);
  const morning = day.getByRole("button", { name: /Утреннее занятие/ });
  await expect(morning).toContainText("Запланировано");
  await expect(morning).toContainText("Бег, Приседания, Бег");
  const unnamed = day.getByRole("button", { name: /Без названия/ });
  await expect(unnamed).toContainText("Упражнения пока не добавлены");
  const mixedLink = day.getByRole("link", { name: /Грудь и кардио/ });
  await expect(mixedLink).toHaveAttribute("href", "/app/workouts/3");
  await expect(mixedLink).toContainText("2 упражнения · 3 подхода");
  const runLink = day.getByRole("link", { name: /Вечерняя пробежка/ });
  await expect(runLink).toHaveAttribute("href", "/app/workouts/4");
  await expect(runLink).toContainText("25 мин · 4 км");
  const completed = main.getByRole("button", { name: /19 декабря.*завершено 1 занятие/ });
  await expect(completed).toHaveAttribute("data-marked", "true");
  await expect(completed).toHaveAttribute("data-planned", "false");
  const planned = main.getByRole("button", { name: /22 декабря.*будущая дата, 2 плана/ });
  await expect(planned).toHaveAttribute("data-marked", "false");
  await expect(planned).toHaveAttribute("data-planned", "true");
  for (const width of [320, 390, 1024, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(total).toBeInViewport();
    const monthBox = (await main.getByRole("region", { name: "Декабрь 2026" }).boundingBox())!;
    const dayBox = (await day.boundingBox())!;
    if (width < 1024) expect(dayBox.y).toBeGreaterThan(monthBox.y + monthBox.height);
    else expect(dayBox.x).toBeGreaterThan(monthBox.x + monthBox.width);
    await expect(
      page.getByRole("navigation").getByRole("button", { name: /^Начать/ }),
    ).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
  const planURL = "**/api/v1/workouts/1/plan";
  const pending = Promise.withResolvers<void>();
  await page.route(planURL, async (route) => {
    await pending.promise;
    await route.fulfill({ status: 503 });
  });
  await page.route("**/api/v1/workouts/2/plan", (route) =>
    route.fulfill({ json: { ...emptyPlan, date: "2026-12-21", version: 1 } }),
  );
  await morning.press("Enter");
  const dialog = page.getByRole("dialog");
  try {
    await expect(dialog).toHaveAccessibleName("Утреннее занятие");
    await expect(dialog.getByRole("status")).toHaveText("Загружаем цели…");
    await expect(dialog.getByRole("listitem")).toHaveText(plan.exercises);
  } finally {
    pending.resolve();
  }
  await expect(dialog.getByRole("alert")).toHaveText("Не удалось загрузить цели.");
  await expect(dialog).toContainText("21 декабря");
  await expect(dialog).toContainText("Спокойный темп");
  await expect(dialog.getByRole("listitem")).toHaveText(plan.exercises);
  const cardio = { name: "Бег", exerciseId: "33", isBodyweight: false, isPersonal: false };
  await page.route(planURL, (route) =>
    route.fulfill({
      json: {
        ...plan,
        date: "2026-12-21",
        version: 1,
        exercises: [
          {
            ...cardio,
            id: "00000000-0000-4000-8000-000000000001",
            cardio: { durationMinutes: 10, distanceMeters: null },
          },
          {
            id: "00000000-0000-4000-8000-000000000002",
            name: "Приседания",
            exerciseId: "1",
            isPersonal: false,
            isBodyweight: true,
            sets: [{ id: "00000000-0000-4000-8000-000000000003", weightGrams: 0, reps: 12 }],
          },
          {
            ...cardio,
            id: "00000000-0000-4000-8000-000000000004",
            cardio: { durationMinutes: null, distanceMeters: 500 },
          },
        ],
      },
    }),
  );
  await dialog.getByRole("button", { name: "Повторить" }).click();
  await expect(dialog.getByRole("listitem")).toContainText(["10 мин", "Приседания", "0,5 км"]);
  const table = dialog.getByRole("table", { name: "Приседания" });
  await expect(table.getByRole("rowheader")).toHaveText("1");
  await expect(table.getByRole("cell")).toHaveText(["0", "12"]);
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  await page.setViewportSize({ width: 320, height: 568 });
  expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  await page.keyboard.press("Escape");
  await expect(morning).toBeFocused();
  // Some browsers activate a button without focusing it first.
  await unnamed.dispatchEvent("click");
  await expect(dialog).toContainText("Упражнения пока не добавлены");
  await dialog.getByRole("button", { name: "Закрыть" }).click();
  await expect(unnamed).toBeFocused();
  await page.route("**/api/v1/workouts/1/plan/start", (route) =>
    route.fulfill({ status: 409, json: { code: "workout_active" } }),
  );
  await day.getByRole("button", { name: "Начать по плану" }).first().click();
  const resume = main.getByRole("link", { name: "Продолжить тренировку" });
  await expect(resume).toBeVisible();
  await day.getByRole("button", { name: "Повторить тренировку" }).first().click();
  await dialog.getByRole("button", { name: "Отмена" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(resume).toBeVisible();
  await expect(today).toHaveAttribute("aria-pressed", "true");
  await main.getByRole("button", { name: /18 декабря.*1 план/ }).click();
  await expect(main.getByText("Пропущено")).toBeVisible();
  await expect(day).toHaveCount(0);
  await planned.click();
  await expect(main.getByText("Запланировано")).toHaveCount(2);
  await expect(main.getByRole("link", { name: "Запланировать ещё" })).toHaveAttribute(
    "href",
    "/app/workouts/plans/new?date=2026-12-22",
  );
  const nav = page.getByRole("navigation");
  const resumeAction = nav.getByRole("link", { name: "Продолжить" });
  await expect(resumeAction).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await expect(main.getByRole("button", { name: /^Начать/ })).toHaveCount(0);
  await main.getByRole("button", { name: /20 декабря.*нет тренировок/ }).click();
  await expect(resumeAction).toBeVisible();
  await expect(main.getByText("За этот день нет записей.")).toBeVisible();
  await expect(main.getByRole("button", { name: "Добавить за 20 декабря" })).toBeVisible();
  await expect(main.getByRole("link", { name: /Запланировать/ })).toHaveCount(0);
  await expect(total).toBeVisible();
  expect(requests).toEqual(["?month=2026-12"]);

  await page.clock.setFixedTime(new Date("2026-12-19T10:00:00Z"));
  await page.reload();
  const completedOnly = main.getByRole("region", { name: /19 декабря, суббота/ });
  await expect(completedOnly.getByRole("link", { name: /Грудь и кардио/ })).toBeVisible();
  await expect(
    completedOnly.getByRole("link", { name: "Запланировать тренировку" }),
  ).toHaveAttribute("href", "/app/workouts/plans/new?date=2026-12-19");
  await expect(completedOnly.getByRole("button", { name: "Начать тренировку" })).toBeEnabled();
});

test("calendar ignores late months and retries without reporting an empty month", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-21T10:00:00Z"));
  const pending = Promise.withResolvers<void>();
  const sent = Promise.withResolvers<void>();
  const retryResponse = Promise.withResolvers<void>();
  let attempts = 0;
  await page.route(calendarURL, async (route) => {
    const month = new URL(route.request().url()).searchParams.get("month");
    if (month === "2026-12") {
      await pending.promise;
      await route.fulfill({ json: { month, completedCount: 0, plannedCount: 0, days: [] } });
      sent.resolve();
    } else if (++attempts === 1) {
      await route.fulfill({ status: 503 });
    } else {
      await retryResponse.promise;
      await route.fulfill({
        json: {
          month,
          completedCount: 0,
          plannedCount: 1,
          days: [{ date: "2027-01-22", completedCount: 0, plannedCount: 1, workouts: [emptyPlan] }],
        },
      });
    }
  });
  const first = page.waitForRequest((request) => calendarURL(new URL(request.url())));
  await page.goto("/app/calendar");
  await first;
  const main = page.getByRole("main");
  const selected = main.getByRole("button", { pressed: true });
  const loading = main.getByRole("status", { name: "Загрузка календаря" });
  const dayPlaceholder = main.locator('div[aria-hidden="true"]');
  const empty = main.getByText("Нет тренировок", { exact: true });
  const action = main.getByRole("button", { name: /^(Начать|Добавить за)/ });
  const plan = main.getByRole("link", { name: "Запланировать тренировку" });
  try {
    await expect(loading).toHaveAttribute("aria-busy", "true");
    await expect(loading.locator('[aria-hidden="true"]')).toBeVisible();
    await expect(dayPlaceholder).toBeVisible();
    await expect(selected).not.toHaveAccessibleName(/нет тренировок/);
    await expect(empty).toHaveCount(0);
    await expect(action).toHaveCount(0);
    await main.getByRole("button", { name: /22 декабря/ }).click();
    await expect(plan).toHaveCount(0);
    await main.getByRole("button", { name: "Следующий месяц" }).click();
    await expect(main.getByRole("alert")).toContainText("Не удалось загрузить тренировки");
    await expect(selected).toHaveAccessibleName(/22 января/);
    await expect(loading).toHaveCount(0);
    await expect(dayPlaceholder).toHaveCount(0);
    await expect(empty).toHaveCount(0);
    await expect(action).toHaveCount(0);
    await expect(plan).toHaveCount(0);
    await main.getByRole("button", { name: "Повторить" }).click();
    await expect(loading).toBeVisible();
    await expect(dayPlaceholder).toBeVisible();
    await expect(main.getByRole("alert")).toHaveCount(0);
    await expect(selected).toHaveAccessibleName(/22 января/);
    retryResponse.resolve();
    await expect(main.getByText("1 план", { exact: true })).toBeVisible();
    await expect(main.getByRole("button", { name: /Без названия/ })).toBeVisible();
    await expect(loading).toHaveCount(0);
    await expect(dayPlaceholder).toHaveCount(0);
    expect(attempts).toBe(2);
  } finally {
    retryResponse.resolve();
    pending.resolve();
  }
  await sent.promise;
  await expect(selected).toHaveAccessibleName(/22 января.*будущая дата, 1 план/);
  await page.getByRole("button", { name: "Сегодня", exact: true }).click();
  await expect(empty).toBeVisible();
  await expect(selected).toHaveAccessibleName(/21 декабря.*нет тренировок/);
});

test.describe("touch calendar", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 640 } });

  async function openTouchCalendar(page: Page) {
    await page.clock.setFixedTime(new Date("2027-01-24T12:00:00Z"));
    await page.goto("/app/calendar");
    const screen = await page.context().newCDPSession(page);
    const selected = page.getByRole("button", { pressed: true });

    async function dragFrom(date: RegExp, dx: number, dy = 0) {
      const box = (await page.getByRole("button", { name: date }).boundingBox())!;
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      // Separate movement and release so Chromium doesn't discard the next tap as a fling stop.
      const now = Date.now() / 1000;
      await screen.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x, y }],
        timestamp: now - 0.3,
      });
      await screen.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x: x + dx, y: y + dy }],
        timestamp: now - 0.1,
      });
      return (type: "touchEnd" | "touchCancel" = "touchEnd") =>
        screen.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: [],
          timestamp: now,
        });
    }

    async function swipeFrom(date: RegExp, dx: number, dy = 0) {
      const release = await dragFrom(date, dx, dy);
      await release();
    }

    return { selected, dragFrom, swipeFrom };
  }

  test("dates follow the finger and keep sliding after release", async ({ page }) => {
    const { selected, dragFrom } = await openTouchCalendar(page);
    await expect(selected).toHaveAccessibleName(/24 января 2027/);
    const date = page.getByRole("button", { name: /16 января 2027/ });
    const start = (await date.boundingBox())!.x;
    const release = await dragFrom(/16 января 2027/, -100);
    await expect.poll(async () => (await date.boundingBox())!.x).toBeCloseTo(start - 100, 0);
    await expect(selected).toHaveAccessibleName(/24 января 2027/);
    await release();
    await expect.poll(async () => (await date.boundingBox())?.x).toBeLessThan(start - 100);
    await expect(selected).toHaveAccessibleName(/24 февраля 2027/);
    await expect(page.getByRole("button", { name: /13 февраля 2027/ })).toBeInViewport();
  });

  test("short and cancelled drags return to the same date without selecting another", async ({
    page,
  }) => {
    const { selected, dragFrom } = await openTouchCalendar(page);
    await expect(selected).toHaveAccessibleName(/24 января 2027/);
    const date = page.getByRole("button", { name: /16 января 2027/ });
    const start = (await date.boundingBox())!.x;
    for (const dx of [-28, -120]) {
      const release = await dragFrom(/16 января 2027/, dx);
      await expect.poll(async () => (await date.boundingBox())!.x).toBeCloseTo(start + dx, 0);
      await release(dx === -28 ? "touchEnd" : "touchCancel");
      await expect.poll(async () => (await date.boundingBox())!.x).toBe(start);
      await expect(selected).toHaveAccessibleName(/24 января 2027/);
    }
    await date.tap();
    await expect(selected).toHaveAccessibleName(/16 января 2027/);
  });

  test("a fast swipe ending before the next frame works with reduced motion", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const { selected } = await openTouchCalendar(page);
    await expect(selected).toHaveAccessibleName(/24 января 2027/);
    await selected.evaluate((day) => {
      const touch = { pointerType: "touch", isPrimary: true, bubbles: true };
      day.dispatchEvent(new PointerEvent("pointerdown", { ...touch, clientX: 280 }));
      day.dispatchEvent(new PointerEvent("pointermove", { ...touch, clientX: 160 }));
      day.dispatchEvent(new PointerEvent("pointerup", { ...touch, clientX: 160 }));
    });
    await expect(selected).toHaveAccessibleName(/24 февраля 2027/);
    await expect(selected).toBeInViewport();
  });

  test("swipes move one month and remember the chosen day across February", async ({ page }) => {
    const { selected, swipeFrom } = await openTouchCalendar(page);
    await page.getByRole("button", { name: /31 января 2027/ }).tap();
    await expect(selected).toHaveAccessibleName(/31 января 2027/);
    await swipeFrom(/16 января 2027/, -150);
    await expect(selected).toHaveAccessibleName(/28 февраля 2027/);
    await swipeFrom(/13 февраля 2027/, -150);
    await expect(selected).toHaveAccessibleName(/31 марта 2027/);
    await swipeFrom(/, 9 марта 2027/, 150);
    await expect(selected).toHaveAccessibleName(/28 февраля 2027/);
    await page.getByRole("button", { name: /24 февраля 2027/ }).tap();
    await expect(selected).toHaveAccessibleName(/24 февраля 2027/);
    await swipeFrom(/13 февраля 2027/, -55, -130);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    await expect(selected).toHaveAccessibleName(/24 февраля 2027/);
    await swipeFrom(/13 февраля 2027/, -150);
    await expect(selected).toHaveAccessibleName(/24 марта 2027/);
    await page.getByRole("button", { name: "Сегодня", exact: true }).tap();
    await expect(selected).toHaveAccessibleName(/24 января 2027/);
  });

  test("a click from a swipe or scroll is ignored but the next tap selects the day", async ({
    page,
  }) => {
    const { selected, swipeFrom } = await openTouchCalendar(page);
    await expect(selected).toHaveAccessibleName(/24 января 2027/);
    await swipeFrom(/16 января 2027/, -150);
    await expect(selected).toHaveAccessibleName(/24 февраля 2027/);

    // Chromium normally omits the compatibility click after a drag. Send it explicitly.
    const releasedOver = page.getByRole("button", { name: /17 февраля 2027/ });
    await releasedOver.dispatchEvent("click", { detail: 1 });
    await expect(selected).toHaveAccessibleName(/24 февраля 2027/);
    await releasedOver.tap();
    await expect(selected).toHaveAccessibleName(/17 февраля 2027/);

    await swipeFrom(/13 февраля 2027/, -55, -130);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    const day = page.getByRole("button", { name: /13 февраля 2027/ });
    await day.dispatchEvent("click", { detail: 1 });
    await expect(selected).toHaveAccessibleName(/17 февраля 2027/);
    await day.tap();
    await expect(selected).toHaveAccessibleName(/13 февраля 2027/);
  });

  test("arrows and swipes keep the chosen day and reload its plans", async ({ page }) => {
    const plans = [{ ...emptyPlan, name: "Кардио" }];
    await page.route(calendarURL, (route) => {
      const month = new URL(route.request().url()).searchParams.get("month");
      const workouts = month === "2027-02" ? plans : [];
      const counts = { completedCount: 0, plannedCount: workouts.length };
      const days = workouts.length ? [{ date: "2027-02-28", ...counts, workouts }] : [];
      return route.fulfill({ json: { month, ...counts, days } });
    });
    const { selected, swipeFrom } = await openTouchCalendar(page);
    const total = page.getByRole("status").filter({ hasText: "За месяц" });
    const cardio = page.getByRole("button", { name: /Кардио/ });
    const strength = page.getByRole("button", { name: /Силовая/ });

    await page.getByRole("button", { name: /31 января 2027/ }).tap();
    await page.getByRole("button", { name: "Следующий месяц" }).tap();
    await expect(selected).toHaveAccessibleName(/28 февраля 2027.*1 план/);
    await expect(total).toContainText("1 план");
    await expect(cardio).toBeVisible();

    await swipeFrom(/13 февраля 2027/, -150);
    await expect(selected).toHaveAccessibleName(/31 марта 2027.*нет тренировок/);
    await expect(total).toContainText("Нет тренировок");
    await expect(cardio).toHaveCount(0);

    plans.push({ ...emptyPlan, id: "3", name: "Силовая" });
    await swipeFrom(/, 9 марта 2027/, 150);
    await expect(selected).toHaveAccessibleName(/28 февраля 2027.*2 плана/);
    await expect(total).toContainText("2 плана");
    await expect(cardio).toBeVisible();
    await expect(strength).toBeVisible();

    await page.getByRole("button", { name: "Предыдущий месяц" }).tap();
    await expect(selected).toHaveAccessibleName(/31 января 2027.*нет тренировок/);
    await expect(total).toContainText("Нет тренировок");
    await expect(cardio).toHaveCount(0);
    await expect(strength).toHaveCount(0);

    await page.getByRole("button", { name: "Сегодня", exact: true }).tap();
    await expect(selected).toHaveAccessibleName(/24 января 2027/);
    await swipeFrom(/16 января 2027/, -150);
    await expect(selected).toHaveAccessibleName(/24 февраля 2027.*нет тренировок/);
    await expect(total).toContainText("2 плана");
    await expect(cardio).toHaveCount(0);
    await expect(strength).toHaveCount(0);
  });
});

test("month navigation remembers the chosen day until another date is picked", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(new Date("2026-01-31T12:00:00Z"));
  await page.goto("/app/calendar");
  const previous = page.getByRole("button", { name: "Предыдущий месяц" });
  const next = page.getByRole("button", { name: "Следующий месяц" });
  const selected = page.getByRole("button", { pressed: true });
  const today = page.getByRole("button", { name: "Сегодня", exact: true });

  await next.click();
  await expect(page.locator("header")).toContainText("Февраль 2026");
  await expect(page.getByRole("heading", { name: "Февраль 2026" })).toBeVisible();
  await expect(selected).toHaveText("28");
  await expect(page.locator('[aria-current="date"]')).toHaveCount(0);
  await page.getByRole("link", { name: "Запланировать тренировку" }).click();
  await expect(page.locator("time")).toHaveAttribute("datetime", "2026-02-28");
  await page.getByRole("link", { name: "Назад" }).click();
  await expect(selected).toHaveText("28");
  await next.click();
  await expect(selected).toHaveAccessibleName(/31 марта 2026/);
  await previous.click();
  await page.getByRole("button", { name: /14 февраля 2026/ }).click();
  await previous.click();
  await expect(selected).toHaveAccessibleName(/14 января 2026/);
  await expect(page.getByRole("heading", { name: "14 января, среда" })).toBeVisible();
  await expect(page.locator('[aria-current="date"]')).toHaveText("31");
  await previous.click();
  await expect(selected).toHaveAccessibleName(/14 декабря 2025/);
  await today.click();
  await expect(selected).toHaveAccessibleName(/31 января 2026/);
  await expect(selected).toHaveAttribute("aria-current", "date");
});

test("calendar distinguishes future days and resets to today when reopened", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date("2026-12-18T10:00:00Z"));
  await page.goto("/app/calendar");
  const main = page.getByRole("main");
  const current = main.locator('[aria-current="date"]');
  const future = main.getByRole("button", { name: /21 декабря 2026/ });
  await expect(current).toHaveAttribute("aria-pressed", "true");
  await expect(future).toHaveAccessibleName(/будущая дата/);
  await expect(future).toBeEnabled();
  await future.click();
  await expect(future).toHaveAttribute("aria-pressed", "true");
  await expect(current).toHaveAttribute("aria-pressed", "false");
  await expect(current).toHaveText("18");
  await expect(main.getByRole("heading", { name: "21 декабря, понедельник" })).toBeVisible();
  await expect(
    main.getByText("Составьте план заранее. Начать занятие можно будет 21 декабря."),
  ).toBeVisible();
  await expect(main.getByRole("button", { name: /^(Начать|Добавить за)/ })).toHaveCount(0);
  const plan = main.getByRole("link", { name: "Запланировать тренировку" });
  await expect(plan).toHaveAttribute("href", "/app/workouts/plans/new?date=2026-12-21");
  const nav = page.getByRole("navigation");
  for (const width of [320, 390, 1024, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(plan).toBeVisible();
    await expect(nav.getByRole("button", { name: "Начать сегодня" })).toBeEnabled();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
  await page.route("**/api/v1/workouts", (route) => route.abort());
  const start = page.waitForRequest("**/api/v1/workouts");
  await nav.getByRole("button", { name: "Начать сегодня" }).click();
  expect((await start).postDataJSON()).not.toHaveProperty("date");

  await page.getByRole("link", { name: "Главная" }).click();
  await page.getByRole("link", { name: "Открыть календарь" }).click();
  await expect(current).toHaveAttribute("aria-pressed", "true");
  await expect(main.getByRole("button", { name: "Начать тренировку" })).toBeVisible();
  await expect(nav.getByRole("button", { name: "Начать тренировку" })).toBeEnabled();
});

test("planning returns to the selected date without starting a workout", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date("2026-12-31T20:30:00Z"));
  const starts: string[] = [];
  await page.route("**/api/v1/workouts", (route) => {
    starts.push(route.request().method());
    return route.abort();
  });
  await page.goto("/app");
  const main = page.getByRole("main");
  await main.getByRole("link", { name: /^30 декабря/ }).click();
  await expect(main.getByRole("button", { pressed: true })).toHaveText("30");
  await main.getByRole("button", { name: "Следующий месяц" }).click();
  const january = main.getByRole("button", { name: /, 1 января 2027/ });
  await january.click();
  const plan = main.getByRole("link", { name: "Запланировать тренировку" });
  await expect(plan).toBeVisible();
  await january.focus();
  await page.keyboard.press("Tab");
  await expect(plan).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/app/workouts/plans/new?date=2027-01-01");
  await expect(main.getByRole("heading", { name: "План тренировки" })).toBeVisible();
  await expect(main.getByLabel("Дата", { exact: true })).toHaveValue("2027-01-01");
  await expect(main.getByRole("button", { name: /^Начать/ })).toHaveCount(0);
  await expect(main.getByRole("progressbar")).toHaveCount(0);
  await page.goBack();
  await expect(january).toHaveAttribute("aria-pressed", "true");

  await page.setViewportSize({ width: 1440, height: 900 });
  await main.getByRole("button", { name: /, 2 января 2027/ }).click();
  await page.goForward();
  const back = main.getByRole("link", { name: "Назад" });
  await expect(back).toBeVisible();
  await expect(main.locator("header")).toContainText("1 января");
  await page.reload();
  await back.click();
  await expect(january).toHaveAttribute("aria-pressed", "true");
  await expect(plan).toBeVisible();
  expect(starts).toEqual([]);
});

test("the selected future day allows recording at local midnight", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.clock.install({ time: new Date("2026-12-20T20:59:00Z") });
  await page.goto("/app/calendar");
  const main = page.getByRole("main");
  await main.getByRole("button", { name: /21 декабря 2026/ }).click();
  const plan = main.getByRole("link", { name: "Запланировать тренировку" });
  const nav = page.getByRole("navigation");
  await expect(plan).toBeVisible();
  await expect(nav.getByRole("button", { name: "Начать сегодня" })).toBeVisible();
  await page.clock.fastForward(61_000);
  await expect(plan).toHaveAttribute("href", "/app/workouts/plans/new?date=2026-12-21");
  await expect(main.getByRole("button", { name: "Начать тренировку" })).toBeVisible();
  await expect(nav.getByRole("button", { name: "Начать", exact: true })).toBeVisible();
});

test("keyboard users can reach the selected day and move by day or week", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.clock.setFixedTime(new Date("2026-12-18T10:00:00Z"));
  await page.goto("/app/calendar");
  await page.getByRole("button", { name: "Следующий месяц" }).focus();
  await page.keyboard.press("Tab");
  const selected = page.getByRole("button", { pressed: true });
  await expect(selected).toBeFocused();
  await expect(selected).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("button", { name: /12 декабря 2026/ })).toBeFocused();
  await expect(selected).toHaveText("18");
  await page.keyboard.press("Enter");
  await expect(selected).toHaveText("12");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Space");
  await expect(selected).toHaveAttribute("aria-current", "date");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Запланировать тренировку" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("main").getByRole("button", { name: "Начать тренировку" }),
  ).toBeFocused();
});

test("updates the open calendar at local midnight", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-31T20:59:00Z") });
  await page.goto("/app/calendar");
  const currentDay = page.locator('button[aria-current="date"][aria-pressed="true"]');
  await expect(currentDay).toHaveAccessibleName(/31 декабря 2026/);
  await page.clock.fastForward(61_000);
  await expect(currentDay).toHaveAccessibleName(/1 января 2027/);
  await expect(page.getByRole("heading", { name: "Январь 2027" })).toBeVisible();
});

test("an explicit calendar selection stays in place at midnight", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-31T20:59:00Z") });
  await page.goto("/app/calendar");
  await page.getByRole("button", { name: /30 декабря 2026/ }).click();
  await page.clock.fastForward(61_000);
  await expect(page.locator('[aria-current="date"]')).toHaveCount(0);
  await expect(page.getByRole("button", { pressed: true })).toHaveAccessibleName(/30 декабря 2026/);
  await page.getByRole("button", { name: "Сегодня", exact: true }).click();
  await expect(page.getByRole("button", { pressed: true })).toHaveAccessibleName(/1 января 2027/);
});

test("returning to today in February keeps the 31st only until midnight", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-02-28T20:59:00Z") });
  await page.goto("/app/calendar");
  const previous = page.getByRole("button", { name: "Предыдущий месяц" });
  const next = page.getByRole("button", { name: "Следующий месяц" });
  const selected = page.getByRole("button", { pressed: true });
  await previous.click();
  await page.getByRole("button", { name: /31 января 2026/ }).click();
  await next.click();
  await expect(selected).toHaveAttribute("aria-current", "date");
  await next.click();
  await expect(selected).toHaveAccessibleName(/31 марта 2026/);
  await previous.click();
  await expect(selected).toHaveAttribute("aria-current", "date");
  await page.clock.fastForward(61_000);
  await expect(selected).toHaveAccessibleName(/, 1 марта 2026/);
  await next.click();
  await expect(selected).toHaveAccessibleName(/, 1 апреля 2026/);
});

for (const [width, fromWorkout] of [
  [390, false],
  [1440, true],
] as const) {
  test(`filters exercises while the list loads at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    // Let the router load the catalog layout before holding the page request.
    const target = (url: URL) =>
      url.pathname === "/app/exercises" && url.searchParams.has("from") === fromWorkout;
    const layout = page.waitForResponse((response) => {
      const headers = response.request().headers();
      return (
        target(new URL(response.url())) &&
        !!headers["next-router-prefetch"] &&
        !headers["next-router-segment-prefetch"]
      );
    });
    await page.goto(fromWorkout ? "/app/workouts/new" : "/app");
    await (await layout).text();
    const release = await holdPageRequest(page, target);
    const catalog = page.getByRole("main");
    const loading = catalog.getByRole("status", { name: "Загрузка упражнений" });
    const search = catalog.getByRole("searchbox", { name: "Поиск по названию" });
    const personal = catalog.getByRole("checkbox", { name: "Только мои" });
    try {
      await page
        .getByRole("link", { name: fromWorkout ? "Открыть каталог" : "Упражнения", exact: true })
        .click();
      await expect(loading).toBeVisible();
      await editFilters(page, async () => {
        await chooseGroup(page, "Ноги");
        await personal.check();
      });
      await search.fill("жим");
      await expect(catalog.getByText("Ничего не найдено")).toHaveCount(0);
      await expect(catalog.getByText(/Найдено \d/)).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    } finally {
      release();
    }
    await expect(catalog.getByText("Ничего не найдено")).toBeVisible();
    await expect(loading).toHaveCount(0);
    await expect(search).toHaveValue("жим");
    await expect(search).toBeFocused();
    await expect(catalog.getByRole("radio", { name: "Силовые" })).toBeChecked();
    await editFilters(page, async () => {
      await expectGroup(page, "Ноги");
      await expect(personal).toBeChecked();
      await personal.uncheck();
    });
    await expect(catalog.getByRole("listitem").locator("strong")).toHaveText(["Жим ногами"]);
    await catalog.getByRole("button", { name: "Сбросить" }).click();
    const sections = catalog.getByRole("list", { name: /^(Силовые|Кардио)$/ });
    await expect(sections.getByRole("listitem")).toHaveCount(catalogSize);
  });
}

for (const width of [320, 390, 1440]) {
  test(`searches and filters the exercise catalog at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 900 });
    await page.goto("/app/exercises");
    const catalog = page.getByRole("main");
    const search = catalog.getByRole("searchbox", { name: "Поиск по названию" });
    const all = catalog.getByRole("radio", { name: "Все" });
    const strength = catalog.getByRole("radio", { name: "Силовые" });
    const personal = catalog.getByRole("checkbox", { name: "Только мои" });
    const reset = catalog.getByRole("button", { name: "Сбросить" });
    const rows = catalog.getByRole("listitem");
    const headings = catalog.getByRole("heading", { level: 2 });
    const filters = catalog.getByRole("button", { name: /^Фильтры/ });
    const mobile = usesFilterSheet(page);
    async function expectFilterCount(count: number) {
      if (mobile) await expect(filters).toHaveAccessibleName(`Фильтры ${count}`);
    }

    if (mobile) {
      await expectFilterCount(0);
      const field = (await search.boundingBox())!;
      const button = (await filters.boundingBox())!;
      expect(button.y).toBe(field.y);
      expect(button.x).toBeGreaterThan(field.x + field.width);
      const radios = await catalog
        .getByRole("radio")
        .evaluateAll((items) => items.map((item) => item.getBoundingClientRect().toJSON()));
      expect(radios).toHaveLength(3);
      const [first, middle, last] = radios;
      expect(first.y).toBeGreaterThanOrEqual(button.y + button.height);
      expect(middle.y).toBe(first.y);
      expect(last.y).toBe(first.y);
      expect(middle.width).toBeCloseTo(first.width, 1);
      expect(last.width).toBeCloseTo(first.width, 1);
      expect(middle.left - first.right).toBeGreaterThan(0);
      expect(last.left - middle.right).toBeCloseTo(middle.left - first.right, 1);
      await expect(all).toBeChecked();
    } else {
      await expect(filters).toBeHidden();
    }

    await expect(reset).toHaveCount(0);
    await editFilters(page, async () => {
      await expect(personal).not.toBeChecked();
      await personal.press("Space");
    });
    await expect(headings).toHaveText(["Ничего не найдено"]);
    await expect(catalog.getByRole("status")).toHaveText(`Найдено 0 из ${catalogSize}`);
    await expect(catalog.getByRole("button", { name: "Создать упражнение" })).toBeVisible();
    await expect(reset).toBeVisible();
    await reset.click();
    await editFilters(page, () => expect(personal).not.toBeChecked());
    await expect(rows).toHaveCount(catalogSize);

    await search.fill("ЛЕЖА жим");
    await expectFilterCount(0);
    await expect(rows.locator("strong")).toHaveText([
      "Жим гантелей лёжа",
      "Жим гантелей лёжа на наклонной скамье",
      "Жим лёжа на горизонтальной скамье в Смите",
      "Жим лёжа на наклонной скамье в Смите",
      "Жим лёжа узким хватом в Смите",
      "Жим штанги лёжа",
      "Жим штанги лёжа с паузой",
    ]);
    await expect(headings).toHaveText(["Силовые"]);
    await expect(catalog.getByRole("status")).toHaveText(`Найдено 7 из ${catalogSize}`);

    await search.clear();
    await editFilters(page, () => chooseGroup(page, "Грудь"));
    await expect(strength).toBeChecked();
    await expect(rows).toHaveCount(11);
    await all.check();
    await editFilters(page, () => expectGroup(page, "Все группы"));
    await expect(rows).toHaveCount(catalogSize);

    await editFilters(page, () => chooseGroup(page, "Ноги"));
    await search.fill("жим");
    await expect(rows.locator("strong")).toHaveText(["Жим ногами"]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    const technique = rows.getByRole("button", {
      name: "Показать технику упражнения «Жим ногами»",
    });
    await technique.click();
    await expect(page.getByRole("dialog", { name: "Жим ногами" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(technique).toBeFocused();
    await expect(search).toHaveValue("жим");
    if (mobile) {
      await expectFilterCount(2);
      await filters.click();
      await personal.check();
      await page.getByRole("checkbox", { name: "Избранное" }).check();
      await page.keyboard.press("Escape");
      await expect(filters).toBeFocused();
      await expectFilterCount(2);
    }
    await editFilters(page, async () => {
      await expectGroup(page, "Ноги");
      await personal.check();
      await expectGroup(page, "Ноги");
    });
    await expectFilterCount(3);
    await expect(rows).toHaveCount(0);
    await strength.press("ArrowRight");
    await expect(catalog.getByRole("radio", { name: "Кардио" })).toBeChecked();
    await expectFilterCount(2);
    await editFilters(page, async () => {
      await expect(personal).toBeChecked();
      await expect(
        catalog.getByRole(mobile ? "radiogroup" : "combobox", { name: "Группа мышц" }),
      ).toHaveCount(0);
      await personal.uncheck();
    });
    await expectFilterCount(1);
    await expect(headings).toHaveText(["Ничего не найдено"]);
    await expect(rows).toHaveCount(0);
    await search.clear();
    await expect(headings).toHaveText(["Кардио"]);
    await expect(rows).toHaveCount(8);
    await strength.check();
    await editFilters(page, () => expectGroup(page, "Все группы"));
    await expect(rows).toHaveCount(strengthCount);

    await editFilters(page, () => personal.check());
    await all.check();
    await editFilters(page, async () => {
      await expect(personal).toBeChecked();
      await chooseGroup(page, "Ноги");
    });
    await search.fill("бег");
    await editFilters(page, () => expect(personal).toBeChecked());
    await expect(headings).toHaveText(["Ничего не найдено"]);
    await reset.click();
    await expect(search).toBeFocused();
    await expect(search).toHaveValue("");
    await expect(all).toBeChecked();
    await expectFilterCount(0);
    await editFilters(page, async () => {
      await expectGroup(page, "Все группы");
      await expect(personal).not.toBeChecked();
    });
    await expect(reset).toHaveCount(0);
    await expect(headings).toHaveText(["Силовые", "Кардио"]);
    await expect(rows).toHaveCount(catalogSize);
  });
}

test("plays only the open exercise and restores keyboard focus after closing", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.install();
  await page.goto("/app/exercises");
  const trigger = page.getByRole("button", { name: "Показать технику упражнения «Бег»" });
  const preview = await trigger.innerHTML();
  await trigger.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Бег" });
  const stage = dialog.getByRole("img");
  const initial = await stage.innerHTML();
  await expect.poll(() => stage.innerHTML()).not.toBe(initial);
  await dialog.getByRole("button", { name: "Пауза" }).click();
  const resume = dialog.getByRole("button", { name: "Продолжить" });
  await expect(resume).toBeVisible();
  const paused = await stage.innerHTML();
  await page.clock.runFor(250);
  expect(await stage.innerHTML()).toBe(paused);
  await resume.click();
  await expect.poll(() => stage.innerHTML()).not.toBe(paused);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  expect(await trigger.innerHTML()).toBe(preview);
});

test("supports manual playback with reduced motion at 320px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.install();
  await page.goto("/app/exercises");
  const name = "Жим гантелей лёжа на наклонной скамье";
  await page.getByRole("button", { name: `Показать технику упражнения «${name}»` }).click();
  const dialog = page.getByRole("dialog", { name });
  const stage = dialog.getByRole("img");
  const still = await stage.innerHTML();
  await page.clock.runFor(250);
  expect(await stage.innerHTML()).toBe(still);
  expect(await dialog.evaluate((el) => el.scrollWidth)).toBe(
    await dialog.evaluate((el) => el.clientWidth),
  );
  await dialog.getByRole("button", { name: "Воспроизвести" }).click();
  await expect.poll(() => stage.innerHTML()).not.toBe(still);
  await dialog.getByRole("button", { name: "Закрыть" }).click();
  await expect(dialog).toHaveCount(0);
});

test("navigation finds a past workout on direct entry and resets after cancellation in another tab", async ({
  page,
  context,
}) => {
  const { csrfToken } = await (await page.request.get("/api/v1/auth/session")).json();
  const created = await page.request.post("/api/v1/workouts", {
    headers: { Origin: new URL(testOptions.baseURL!).origin, "X-CSRF-Token": csrfToken },
    data: { date: "2024-02-29", utcOffsetMinutes: 180 },
  });
  expect(created.status()).toBe(201);
  const nav = page.getByRole("navigation");
  const resume = nav.getByRole("link", { name: "Продолжить", exact: true });
  const reads: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === activeWorkout) reads.push(request.method());
  });
  await page.goto("/app");
  await expect(resume).toBeVisible();
  await nav.getByRole("link", { name: "Профиль" }).click();
  await expect(page).toHaveURL("/app/profile");
  await expect(resume).toBeVisible();
  await page.goto("/app/exercises?from=workout");
  await expect(resume).toBeVisible();
  expect(reads).toEqual([]);
  await page.goto("/app/profile");
  await expect(resume).toBeVisible();
  expect(reads).toEqual(["GET"]);
  await page.clock.setFixedTime(new Date("2026-12-18T10:00:00Z"));
  await page.goto("/app/calendar");
  await page.getByRole("button", { name: /21 декабря 2026/ }).click();
  const current = page.getByRole("region", { name: "Активная тренировка" });
  await expect(current).toContainText("29 февраля 2024");
  await expect(current).toContainText("Запись задним числом");
  await expect(current.getByLabel("Время с начала тренировки")).toHaveCount(0);
  await expect(current.getByRole("link", { name: "Продолжить" })).toBeVisible();
  await expect(resume).toHaveCount(0);
  expect(reads).toEqual(["GET", "GET"]);
  const diary = await context.newPage();
  await diary.goto("/app");
  const card = diary.getByRole("link", { name: "Продолжить тренировку" });
  await expect(card).toBeVisible();
  const other = await context.newPage();
  await other.goto("/app/workouts/new");
  await expect(
    other.getByRole("navigation").getByRole("link", { name: "Идёт тренировка" }),
  ).toBeVisible();
  await other.getByRole("button", { name: "Отменить тренировку" }).click();
  await other.getByRole("dialog").getByRole("button", { name: "Отменить тренировку" }).click();
  await expect(nav.getByRole("button", { name: "Начать сегодня" })).toBeEnabled();
  await expect(current).toHaveCount(0);
  await expect(
    diary.getByRole("navigation").getByRole("button", { name: /^Начать/ }),
  ).toBeEnabled();
  await expect(card).toHaveCount(0);
  await diary.close();
  await other.close();
});

test("returning to a confirmed workout clears a lost response after navigation", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2024-02-20T10:00:00Z"));
  await page.goto("/app");
  const nav = page.getByRole("navigation");
  await nav.getByRole("button", { name: /^Начать/ }).click();
  const active = page.getByRole("heading", { name: "Активная тренировка" });
  await expect(active).toBeVisible();
  await nav.getByRole("link", { name: "Календарь" }).click();
  const main = page.getByRole("main");
  await expect(main.getByRole("link", { name: "Продолжить" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Продолжить" })).toHaveCount(0);
  await expect(main.getByRole("link", { name: "Запланировать", exact: true })).toBeVisible();
  await expect(main.getByText("За этот день нет записей.")).toHaveCount(0);
  await main.getByRole("button", { name: /19 февраля 2024/ }).click();
  await page.route("**/api/v1/workouts", (route) => route.abort(), { times: 1 });
  await main.getByRole("button", { name: "Добавить за 19 февраля" }).click();
  const error = main.getByRole("alert");
  await expect(error).toContainText("Не удалось добавить тренировку за");
  await page.goBack();
  await expect(active).toBeVisible();
  await expect(error).toHaveCount(0);
});
