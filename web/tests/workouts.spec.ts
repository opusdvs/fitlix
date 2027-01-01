import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { authenticate, testAccount, testOptions } from "./auth";
import { cancellationTests } from "./cancellation";
import { collapseAndResumeBackdatedWorkout, completionTests } from "./completion";
import { addExercise, chooseGroup, editFilters } from "./picker";

const path = "/app/workouts/new";
const endpoint = "/api/v1/workouts";
const extraWeightHint = "Если занимаетесь без отягощения, оставьте 0 кг.";
test.use({ ...testOptions, timezoneId: "Asia/Kathmandu" });

function exerciseActions(page: Page, name?: string) {
  return page.getByRole("button", {
    name: name ? `Действия упражнения «${name}»` : /^Действия упражнения/,
  });
}

async function removeExercise(page: Page, name?: string) {
  await exerciseActions(page, name).first().click();
  await page
    .getByRole("button", {
      name: name ? `Убрать из тренировки «${name}»` : /^Убрать из тренировки/,
    })
    .click();
}

function recordVibrations(page: Page) {
  return page.evaluateHandle(() => {
    const log: number[] = [];
    Object.defineProperty(navigator, "vibrate", {
      configurable: true,
      value(duration: number) {
        log.push(duration);
        return true;
      },
    });
    return log;
  });
}

test("direct entry waits for explicit start and preserves selection across competing starts", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await authenticate(page);
  await page.goto(path);
  const start = page.getByRole("button", { name: "Начать тренировку" });
  await expect(start).toBeVisible();
  await page.getByRole("link", { name: "Открыть каталог" }).click();
  await addExercise(page, "Бег");
  await expect(start).toBeVisible();
  const more = page.getByRole("link", { name: "Добавить упражнение" });
  await expect(more).toBeInViewport({ ratio: 1 });
  await expect(start).toBeInViewport({ ratio: 1 });
  expect((await more.boundingBox())!.y).toBeGreaterThan(420);
  expect((await start.boundingBox())!.y).toBeGreaterThan((await more.boundingBox())!.y);
  await expect(page.getByRole("button", { name: /Добавить подход/ })).toHaveCount(0);
  await expect(page.getByText(extraWeightHint)).toHaveCount(0);
  expect((await page.request.get(endpoint + "/active")).status()).toBe(204);

  const other = await context.newPage();
  await other.goto("/app/exercises?from=workout");
  await addExercise(other, "Приседания");
  await expect(other.getByText("Свой вес", { exact: true })).toBeVisible();
  // Move to reps as soon as the row appears, before the browser paints the next frame.
  await other.evaluate(() => {
    const observer = new MutationObserver(() => {
      const reps = document.querySelector<HTMLInputElement>('[data-field="reps"]');
      if (!reps) return;
      observer.disconnect();
      reps.focus();
    });
    observer.observe(document.body, { childList: true, subtree: true });
  });
  await other.getByRole("button", { name: /Добавить подход/ }).click();
  await expect(other.getByText("+ кг", { exact: true })).toBeVisible();
  await expect(other.getByText(extraWeightHint)).toBeVisible();
  await other.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => done())));
  await expect(other.getByLabel(/Повторения, подход 1/)).toBeFocused();
  await other.getByLabel(/Повторения, подход 1/).fill("12");
  await expect(other.getByLabel(/Повторения, подход 1/)).toHaveValue("12");
  await expect(other.getByRole("button", { name: /^(Ввести|Отметить) подход/ })).toHaveCount(0);
  await expect(other.getByRole("checkbox")).toHaveCount(0);
  await expect(other.getByRole("progressbar")).toHaveCount(0);
  const secondStart = other.getByRole("main").getByRole("button", { name: "Начать тренировку" });
  await expect(secondStart).toBeVisible();

  const response = page.waitForResponse("**" + endpoint);
  await start.click();
  const created = await response;
  expect(created.status()).toBe(201);
  expect(created.request().postDataJSON()).toEqual({
    utcOffsetMinutes: 345,
    exercises: [
      {
        id: expect.any(String),
        exerciseId: expect.any(String),
        cardio: { durationMinutes: null, distanceMeters: null, completed: false },
      },
    ],
  });
  const workout = await created.json();
  expect(workout.startedAt).toMatch(/\+05:45$/);
  await expect(page.getByRole("heading", { name: "Активная тренировка" })).toBeVisible();
  await expect(page.locator("header time")).toHaveAttribute("datetime", workout.startedAt);
  await expect(start).toHaveCount(0);
  await expect(page.getByText("После перезагрузки страницы", { exact: false })).toHaveCount(0);
  const list = page.getByRole("list", { name: "Упражнения" });
  await expect(list).toContainText("Бег");
  await expect(list.getByRole("checkbox")).toHaveCount(0);
  await expect(page.getByRole("progressbar")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.getByRole("link", { name: "Свернуть" }).click();
  await page.getByRole("navigation").getByRole("link", { name: "Продолжить" }).click();
  await expect(page).toHaveURL(path);
  await expect(list).toContainText("Бег");
  const reload = await page.reload();
  expect(await reload!.text()).toContain(workout.startedAt);
  await expect(page.locator("header time")).toHaveAttribute("datetime", workout.startedAt);
  await expect(list.locator("strong")).toHaveText(["Бег"]);
  expect(await (await page.request.get(endpoint + "/active")).json()).toEqual(workout);

  await secondStart.click();
  const otherNames = other.getByRole("list", { name: "Упражнения" }).locator("strong");
  await expect(otherNames).toHaveText(["Бег"]);
  await other.getByRole("button", { name: "Добавить в конец" }).click();
  await expect(other.getByText("Изменения сохранены")).toBeVisible();
  await expect(otherNames).toHaveText(["Бег", "Приседания"]);
  await expect(other.getByLabel(/Повторения, подход 1/)).toHaveValue("12");
  await removeExercise(page, "Бег");
  await expect(page.getByRole("main").getByRole("alert")).toContainText("на другом устройстве");
  await expect(page.getByText("Нет упражнения", { exact: true })).toHaveCount(2);
  const review = page.getByRole("button", { name: "Сверить изменения" });
  await expect(review).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: "Загрузить из аккаунта" })).toHaveCount(0);
  await review.click();
  const dialog = page.getByRole("dialog", { name: "Сверить изменения" });
  await expect(dialog.getByRole("heading", { name: "Бег" })).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "Приседания" })).toBeVisible();
  await expect(dialog).toContainText("— × 12");
  await page.getByRole("button", { name: "Загрузить из аккаунта" }).click();
  await expect(list.locator("strong")).toHaveText(["Бег", "Приседания"]);
  await expect(page.getByRole("progressbar")).toContainText("0 / 1");
  const reps = page.getByLabel(/Повторения, подход 1/);
  const remote = other.getByLabel(/Повторения, подход 1/);
  await expect(reps).toHaveValue("12");
  await reps.fill("9");
  await expect(page.getByText("Изменения сохранены")).toBeVisible();
  await remote.fill("10");
  await remote.blur();
  const comparison = other.getByRole("list", { name: "Упражнения" });
  await expect(comparison.getByRole("heading", { name: "Приседания, подход 1" })).toBeVisible();
  await expect(comparison.locator("dd")).toHaveText(["— × 10", "— × 9"]);
  await expect(comparison.locator("dd strong")).toHaveText(["10", "9"]);
  const open = other.getByRole("button", { name: "Сверить изменения" });
  await open.click();
  const versions = other.getByRole("dialog");
  await expect(versions.locator("dd")).toHaveText(["— × 10", "— × 9"]);
  await other.keyboard.press("Escape");
  await expect(open).toBeFocused();
  await remote.fill("0");
  await open.click();
  await expect(versions.getByRole("button", { name: "Сохранить мои изменения" })).toBeDisabled();
  await versions.getByRole("button", { name: "Вернуться к тренировке" }).click();
  await expect(open).toBeFocused();
  await remote.fill("11");
  await expect(comparison.locator("dd")).toHaveText(["— × 11", "— × 9"]);
  await open.click();
  await versions.getByRole("button", { name: "Загрузить из аккаунта" }).click();
  await expect(remote).toHaveValue("9");
  await other.close();
});

test("cardio saves time alone, corrections, marks and conflicts in a mixed workout", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await authenticate(page);
  await page.goto("/app/exercises?from=workout");
  await addExercise(page, "Бег");
  const minutes = page.getByLabel(/Время, мин, «Бег»/);
  const distance = page.getByLabel(/Дистанция, км, «Бег»/);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const mark = button("Отметить бег выполненным");
  const done = button("Снять отметку выполнения «Бег», позиция 1");
  const saved = page.getByText("Изменения сохранены");
  await minutes.fill("0");
  await button("Начать тренировку").click();
  await expect(minutes).toBeFocused();
  await expect(minutes).toHaveAttribute("aria-invalid", "true");
  await minutes.fill("20");
  await expect(mark).toHaveCount(0);
  await button("Начать тренировку").click();
  await expect(mark).toBeVisible();
  await expect(distance).toHaveValue("");
  await page.getByRole("link", { name: "Добавить упражнение" }).click();
  await addExercise(page, "Жим штанги лёжа");
  await page.getByRole("button", { name: /Добавить подход/ }).click();
  await expect(page.getByLabel(/Вес, кг, подход 1/)).toBeFocused();
  await minutes.focus();
  await expect(mark).toBeVisible();
  await expect(saved).toBeVisible();
  const pulses = await recordVibrations(page);
  await page.route(
    "**/workouts/*/exercises",
    async (route) => {
      const response = await route.fetch();
      expect((await response.json()).exercises[0].cardio).toEqual({
        durationMinutes: 20,
        distanceMeters: null,
        completed: true,
      });
      await route.abort();
    },
    { times: 1 },
  );
  await mark.click();
  await expect(done).toBeVisible();
  expect(await pulses.jsonValue()).toEqual([]);
  await expect(button("Ввести подход 1")).toBeVisible();
  await expect(page.getByRole("progressbar")).toContainText("0 / 1");
  await button("Повторить").click();
  await expect(saved).toBeVisible();
  await page.reload();
  await expect(done).toBeVisible();
  await minutes.fill("21");
  await distance.fill("3.025");
  await distance.blur();
  await expect(done).toBeVisible();
  await expect(saved).toBeVisible();
  await page.reload();
  await expect(distance).toHaveValue("3,025");
  await expect(minutes).toHaveValue("21");
  await done.click();
  await expect(mark).toBeVisible();
  await expect(distance).toHaveValue("3,025");
  await distance.fill("0");
  await button("Исправить дистанцию").click();
  await expect(distance).toBeFocused();
  await distance.clear();
  await mark.click();
  await expect(done).toBeVisible();
  await expect(saved).toBeVisible();
  const other = await context.newPage();
  await other.goto(path);
  await minutes.clear();
  await expect(done).toHaveCount(0);
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 844 });
    await button("Ввести время").click();
    await expect(minutes).toBeFocused();
    await expect(distance).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
  await minutes.fill("22");
  await expect(saved).toBeVisible();
  await other.getByLabel(/Дистанция, км, «Бег»/).fill("3,2");
  await expect(other.locator("dd")).toHaveText([
    "21 мин, 3,2 км (выполнено)",
    "22 мин, — км (не выполнено)",
  ]);
  await other.getByRole("button", { name: /Снять отметку выполнения «Бег»/ }).click();
  await expect(other.locator("dd")).toHaveText(["21 мин, 3,2 км", "22 мин, — км"]);
  await other.getByRole("button", { name: /Отметить «Бег» выполненным/ }).click();
  await other.getByRole("button", { name: "Сверить изменения" }).click();
  await expect(other.getByRole("dialog").locator("dd")).toHaveText([
    "21 мин, 3,2 км (выполнено)",
    "22 мин, — км (не выполнено)",
  ]);
  await other.getByRole("button", { name: "Сохранить мои изменения" }).click();
  await expect(other.getByText("Изменения сохранены")).toBeVisible();
  await other.close();
  await page.reload();
  await expect(minutes).toHaveValue("21");
  await expect(distance).toHaveValue("3,2");
  await expect(done).toBeVisible();
  await removeExercise(page, "Бег");
  await page.getByRole("dialog").getByRole("button", { name: "Удалить" }).click();
  await expect(minutes).toHaveCount(0);
  await expect(saved).toBeVisible();
});

// The calendar case starts an empty workout for the editing suite. The motion
// cases use isolated local drafts. Only the final reorder case starts that workout.
let account: Awaited<ReturnType<typeof testAccount>>;
let draftAccount: Awaited<ReturnType<typeof testAccount>>;
test.beforeAll(async ({ browser }) => {
  account = await testAccount(browser);
  draftAccount = await testAccount(browser);
});

test("calendar start blocks repeated clicks and recovers a lost response", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.context().addCookies(account.cookies);
  await page.goto("/app/calendar");
  const pending = Promise.withResolvers<void>();
  let attempts = 0;
  let original: unknown;
  await page.route("**" + endpoint, async (route) => {
    attempts++;
    if (attempts === 1) {
      const response = await route.fetch();
      expect(response.status()).toBe(201);
      original = await response.json();
      await pending.promise;
      await route.abort();
    } else {
      await route.continue();
    }
  });
  const start = page.getByRole("main").getByRole("button", { name: "Начать тренировку" });
  await start.click();
  const busy = page.getByRole("button", { name: "Начинаем…" });
  await expect(busy).toHaveCount(2);
  await expect(busy.first()).toBeDisabled();
  await expect(busy.last()).toBeDisabled();
  pending.resolve();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "Не удалось начать тренировку",
  );
  await expect(page).toHaveURL("/app/calendar");
  const response = page.waitForResponse("**" + endpoint);
  await page.getByRole("button", { name: "Повторить" }).click();
  const retry = await response;
  expect(retry.status()).toBe(200);
  expect(await retry.json()).toEqual(original);
  await expect(page).toHaveURL(path);
  await expect(page.getByRole("heading", { name: "Активная тренировка" })).toBeVisible();
  await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
  expect(attempts).toBe(2);
});

test("autosaves the latest details in order and reopens the edited local date", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await authenticate(page);
  await page.goto(path);
  const started = page.waitForResponse("**" + endpoint);
  await page.getByRole("main").getByRole("button", { name: "Начать тренировку" }).click();
  const original = await (await started).json();
  const name = page.getByLabel("Название тренировки");
  const notes = page.getByLabel("Заметки", { exact: true });
  const date = page.getByLabel("Дата", { exact: true });
  await expect(date).toHaveValue(original.date);
  const pause = Promise.withResolvers<void>();
  const writes: unknown[] = [];
  await page.route("**/workouts/*/details", async (route) => {
    writes.push(route.request().postDataJSON());
    if (writes.length === 1) await pause.promise;
    await route.continue();
  });
  await name.fill("Спи");
  await name.fill("Спина");
  await expect(page.getByRole("heading", { name: "Спина" })).toBeVisible();
  expect(writes).toHaveLength(0);
  await expect.poll(() => writes.length).toBe(1);
  await date.fill("2024-02-29");
  await notes.fill("До обеда\nБез боли");
  await notes.blur();
  await expect(page.getByText("Сохраняем изменения…")).toBeVisible();
  expect(writes).toHaveLength(1);
  try {
    await collapseAndResumeBackdatedWorkout(page, "2024-02-29");
  } finally {
    pause.resolve();
  }
  await expect(page.getByText("Изменения сохранены")).toBeVisible();
  expect(writes).toEqual([
    { name: "Спина", date: original.date, notes: "", version: 1 },
    { name: "Спина", date: "2024-02-29", notes: "До обеда\nБез боли", version: 2 },
  ]);
  await page.reload();
  await expect(name).toHaveValue("Спина");
  await expect(notes).toHaveValue("До обеда\nБез боли");
  await expect(page.locator("header")).toContainText("29 февраля 2024");
  await expect(page.locator("header")).toContainText("Запись задним числом");
  await expect(page.locator("header time")).toHaveCount(0);
  expect((await (await page.request.get(endpoint + "/active")).json()).startedAt).toBe(
    original.startedAt,
  );
  await date.fill("2999-01-01");
  await expect(date).toHaveAttribute("aria-invalid", "true");
  await date.fill(original.date);
  await expect(page.locator("header time")).toHaveAttribute("datetime", original.startedAt);
  await name.clear();
  await notes.clear();
  await expect(page.getByText("Изменения сохранены")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Активная тренировка" })).toBeVisible();
});

test.describe("editing an active workout", () => {
  test.beforeEach(async ({ page }) => {
    await page.context().addCookies(account.cookies);
    await page.goto("/app");
    const nav = page.getByRole("navigation");
    await nav
      .getByRole("button", { name: /^Начать/ })
      .or(nav.getByRole("link", { name: "Продолжить" }))
      .click();
    await expect(page.locator("header time")).toBeVisible();
  });

  test.describe("workout completion", completionTests);
  test.describe("workout cancellation", cancellationTests);

  test("undo restores the removed set and exercise in place without reverting other edits", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("link", { name: "Открыть каталог" }).click();
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    await button("Выбрать упражнение «Приседания»").click();
    await button("Выбрать упражнение «Жим ногами»").click();
    await addExercise(page, "Бег");
    const list = page.getByRole("list", { name: "Упражнения" });
    const press = list.getByRole("listitem").filter({ hasText: "Жим ногами" });
    const saved = page.getByText("Изменения сохранены");
    const undo = button("Отменить");
    for (const [i, weight] of ["60", "72,5", "80"].entries()) {
      await press.getByRole("button", { name: /Добавить подход/ }).click();
      await press
        .getByLabel(/Вес, кг, подход/)
        .nth(i)
        .fill(weight);
      await press
        .getByLabel(/Повторения, подход/)
        .nth(i)
        .fill(String(12 - i));
    }
    await press.getByRole("checkbox").nth(1).check();
    await expect(saved).toBeVisible();
    await press.getByRole("button", { name: /Удалить подход 2/ }).click();
    await button("Удалить").click();
    await expect(press.getByRole("checkbox")).toHaveCount(2);
    await expect(undo).toBeInViewport({ ratio: 1 });
    await undo.click();
    await expect(press.getByRole("checkbox").nth(1)).toBeChecked();
    await expect(undo).toHaveCount(0);

    await page.setViewportSize({ width: 1440, height: 844 });
    await removeExercise(page, "Жим ногами");
    await button("Удалить").click();
    await expect(press).toHaveCount(0);
    await expect(saved).toBeVisible();
    await list.getByLabel(/Время, мин/).fill("15");
    await expect(undo).toBeInViewport({ ratio: 1 });
    await undo.click();
    await expect(saved).toBeVisible();
    await page.reload();
    await expect(list.locator("strong")).toHaveText(["Приседания", "Жим ногами", "Бег"]);
    await expect(press.getByRole("checkbox")).toHaveCount(3);
    await expect(press.getByRole("checkbox").nth(1)).toBeChecked();
    await expect(press.getByLabel(/Вес, кг, подход 2/)).toHaveValue("72,5");
    await expect(press.getByLabel(/Повторения, подход 2/)).toHaveValue("11");
    await expect(list.getByLabel(/Время, мин/)).toHaveValue("15");
    await removeExercise(page, "Приседания");
    for (const name of ["Жим ногами", "Бег"]) {
      await removeExercise(page, name);
      await button("Удалить").click();
    }
    await expect(undo).toBeVisible();
    await undo.click();
    await expect(list.getByLabel(/Время, мин/)).toHaveValue("15");
    await page.clock.install();
    await removeExercise(page, "Бег");
    await button("Удалить").click();
    await expect(undo).toBeVisible();
    await page.clock.fastForward(5000);
    await expect(undo).toHaveCount(0);
    await expect(saved).toBeVisible();
  });

  test("system theme follows the device without losing a set in progress", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ colorScheme: "light" });
    await page.getByRole("link", { name: "Открыть каталог" }).click();
    await addExercise(page, "Жим штанги лёжа");
    const add = page.getByRole("button", { name: /Добавить подход/ });
    await add.click();
    const first = page.getByLabel(/Вес, кг, подход 1/);
    await first.fill("80");
    await page.getByLabel(/Повторения, подход 1/).fill("10");
    const done = page.getByRole("checkbox", { name: /Выполнен подход 1/ });
    await done.check();
    await add.click();
    const second = page.getByLabel(/Вес, кг, подход 2/);
    await second.fill("92,5");
    await expect(second).toHaveCSS("background-color", "rgb(255, 255, 255)");
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(second).toHaveCSS("background-color", "rgb(16, 32, 29)");
    await expect(second).toHaveCSS("color", "rgb(243, 250, 246)");
    await expect(first).toHaveCSS("background-color", "rgb(32, 80, 63)");
    await expect(second).toBeFocused();
    await expect(second).toHaveValue("92,5");
    await expect(done).toBeChecked();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ colorScheme: "light" });
    await expect(first).toHaveCSS("background-color", "rgb(228, 248, 233)");
    await expect(second).toHaveValue("92,5");
    await expect(done).toBeChecked();
    await removeExercise(page, "Жим штанги лёжа");
    await page.getByRole("dialog").getByRole("button", { name: "Удалить" }).click();
    await expect(page.getByText("Изменения сохранены")).toBeVisible();
  });

  test("counts finished exercises independently of strength sets", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const header = page.locator("header");
    const exercises = header.getByLabel("Выполненные упражнения");
    const sets = header.getByRole("progressbar", { name: "Выполненные подходы" });
    await expect(exercises).toHaveText("0 из 0 · 0 %");
    await expect(sets).toHaveCount(0);

    const press = "Жим штанги лёжа";
    const squat = "Приседания";
    const empty = "Жим гантелей лёжа";
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    await page.getByRole("link", { name: "Открыть каталог" }).click();
    for (const name of [press, "Бег", squat, empty]) {
      await button(`Выбрать упражнение «${name}»`).click();
    }
    await button("Добавить в тренировку").click();
    await expect(exercises).toHaveText("0 из 4 · 0 %");
    const reps = page.getByLabel(/Повторения, подход/);
    for (const name of [press, press, squat, squat]) {
      await page.getByRole("button", { name: `Добавить подход «${name}»` }).click();
      await reps.last().fill("8");
    }
    const marks = page.getByRole("checkbox");
    for (const i of [0, 1, 2]) await marks.nth(i).check();
    await page.getByLabel(/Время, мин, «Бег»/).fill("5");
    await button("Отметить бег выполненным").click();
    await expect(exercises).toHaveText("2 из 4 · 50 %");
    await expect(sets).toContainText("3 / 4");
    await expect(page.getByText("Изменения сохранены")).toBeVisible();
    await page.reload();
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(exercises).toHaveText("2 из 4 · 50 %");
    await button("Снять отметку выполнения «Бег», позиция 2").click();
    await expect(exercises).toHaveText("1 из 4 · 25 %");
    await expect(sets).toContainText("3 / 4");

    for (const [name, progress] of [
      [empty, "1 из 3 · 33 %"],
      [squat, "1 из 2 · 50 %"],
      ["Бег", "1 из 1 · 100 %"],
      [press, "0 из 0 · 0 %"],
    ]) {
      await removeExercise(page, name);
      if (name !== empty) await button("Удалить").click();
      await expect(page.getByText("Изменения сохранены")).toBeVisible();
      await expect(exercises).toHaveText(progress);
    }
  });

  test("replaces only the chosen block after confirming loss of completed and draft sets", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const bar = "Жим штанги лёжа";
    const dumbbells = "Жим гантелей лёжа";
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    const choose = (name: string) => button(`Выбрать упражнение «${name}»`);
    const saved = page.getByText("Изменения сохранены");
    const readBlocks = async () =>
      (await (await page.request.get(endpoint + "/active")).json()).exercises;
    await page.getByRole("link", { name: "Открыть каталог" }).click();
    for (const name of ["Приседания", bar, "Бег"]) await choose(name).click();
    await button("Добавить в тренировку").click();
    await page.getByLabel(/Время, мин, «Бег»/).fill("20");
    const add = page.getByRole("button", { name: /Добавить подход.*Жим штанги/ });
    await add.click();
    await page.getByLabel(/Вес, кг, подход 1/).fill("80");
    await page.getByLabel(/Повторения, подход 1/).fill("10");
    const done = page.getByRole("checkbox").first();
    await done.check();
    await add.click();
    await page.getByLabel(/Вес, кг, подход 2/).fill("75");
    await page.getByLabel(/Повторения, подход 2/).fill("8");
    await expect(saved).toBeVisible();
    const before = await readBlocks();
    const dialog = page.getByRole("dialog", { name: "Заменить упражнение?" });
    async function replace() {
      await exerciseActions(page, bar).click();
      await page.getByRole("link", { name: /Заменить.*Жим штанги/ }).click();
      await expect(page.getByRole("heading", { name: "Выбор замены" })).toBeVisible();
      await expect(choose(bar)).toHaveCount(0);
      await page.getByRole("searchbox").fill("жим гантелей");
      await choose("Жим гантелей сидя").click();
      await choose(dumbbells).click();
      await expect(choose("Жим гантелей сидя")).toHaveAttribute("aria-pressed", "false");
      await button("Продолжить").click();
      await expect(dialog).toContainText(dumbbells);
      await expect(dialog).toContainText("80 кг × 10");
      await expect(dialog).toContainText("75 кг × 8");
    }
    await replace();
    await dialog.getByRole("button", { name: "Отмена" }).click();
    await expect(done).toBeChecked();
    await expect(page.getByLabel(/Повторения, подход 2/)).toHaveValue("8");
    expect(await readBlocks()).toEqual(before);
    await page.setViewportSize({ width: 1280, height: 900 });
    await replace();
    await dialog.getByRole("button", { name: "Заменить и удалить подходы" }).click();
    await expect(saved).toBeVisible();
    await page.reload();
    await expect(page.getByLabel(/Вес, кг, подход 1.*Жим гантелей/)).toHaveValue("");
    await expect(page.getByLabel(/Повторения, подход 1/)).toHaveValue("");
    await expect(done).not.toBeChecked();
    const after = await readBlocks();
    expect(after).toEqual([
      before[0],
      expect.objectContaining({
        exercise: expect.objectContaining({ name: dumbbells }),
        sets: [{ id: expect.any(String), weightGrams: null, reps: null, completed: false }],
      }),
      before[2],
    ]);
    expect(after[1].id).not.toBe(before[1].id);
    for (const name of ["Приседания", dumbbells, "Бег"]) {
      await removeExercise(page, name);
      if (name === "Бег") await button("Удалить").click();
      await expect(saved).toBeVisible();
    }
  });

  test("replaces an empty exercise directly but warns about an unmarked distance", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    const replace = page.getByRole("link", { name: /Заменить упражнение/ });
    const saved = page.getByText("Изменения сохранены");
    await page.getByRole("link", { name: "Открыть каталог" }).click();
    await addExercise(page, "Приседания");
    await exerciseActions(page).click();
    await replace.click();
    await expect(button("Заменить")).toBeDisabled();
    const favorite = button("Избранное: Бег");
    await favorite.click();
    await expect(favorite).toHaveAttribute("aria-pressed", "true");
    await button("Выбрать упражнение «Бег»").click();
    await button("Заменить").click();
    const distance = page.getByLabel(/Дистанция, км, «Бег»/);
    await expect(distance).toHaveValue("");
    await distance.fill("3,2");
    await exerciseActions(page, "Бег").click();
    const stale = await replace.getAttribute("href");
    await page.keyboard.press("Escape");
    async function chooseSquat() {
      await exerciseActions(page).click();
      await replace.click();
      await editFilters(page, () => page.getByRole("checkbox", { name: "Избранное" }).check());
      await expect(page.getByText("В избранном нет других упражнений")).toBeVisible();
      await button("Показать все упражнения").click();
      await button("Выбрать упражнение «Приседания»").click();
      await button("Продолжить").click();
    }
    await chooseSquat();
    const warning = page.getByRole("dialog", { name: "Заменить упражнение?" });
    await expect(warning).toContainText("3,2 км");
    await expect(warning).toContainText("Не отмечено");
    await page.keyboard.press("Escape");
    await expect(distance).toHaveValue("3,2");
    await chooseSquat();
    await button("Заменить и удалить результат").click();
    await expect(page.getByLabel(/Дополнительный вес, кг, подход 1/)).toHaveValue("");
    await expect(saved).toBeVisible();
    await exerciseActions(page).click();
    await replace.click();
    await favorite.click();
    await expect(favorite).toHaveAttribute("aria-pressed", "false");
    await page.goto(stale!);
    await expect(page.getByText("Упражнение недоступно для замены")).toBeVisible();
    await page.getByRole("link", { name: "Вернуться к тренировке", exact: true }).click();
    await removeExercise(page, "Приседания");
    await expect(saved).toBeVisible();
  });

  test("collapses completed exercises independently and keeps the sets editable", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    const squat = "Приседания со штангой на плечах";
    await page.getByRole("link", { name: "Открыть каталог" }).click();
    await addExercise(page, squat);
    const preview = (name: string) => button(`Показать технику упражнения «${name}»`);
    await expect(preview(squat).locator("svg")).toBeVisible();
    const fold = button(`Свернуть упражнение «${squat}», позиция 1`);
    const expand = button(`Раскрыть упражнение «${squat}», позиция 1`);
    const weight = page.getByLabel(/Вес, кг, подход 1/);
    const done = page.getByRole("checkbox");
    for (const [i, kg] of ["60", "80"].entries()) {
      await page.getByRole("button", { name: /Добавить подход/ }).click();
      await expect(fold).toHaveCount(0);
      await page
        .getByLabel(/Вес, кг, подход/)
        .nth(i)
        .fill(kg);
      await page
        .getByLabel(/Повторения, подход/)
        .nth(i)
        .fill("12");
      await done.nth(i).check();
    }
    await expect(preview(squat).locator("svg")).toBeVisible();
    await fold.click();
    await expect(expand).toHaveAttribute("aria-expanded", "false");
    await expect(preview(squat).locator("svg")).toBeVisible();
    await preview(squat).click();
    await page.getByRole("dialog").getByRole("button", { name: "Закрыть" }).click();
    await expect(expand).toHaveAttribute("aria-expanded", "false");
    await expect(expand).toContainText("2 подхода · 60–80 кг · 24 повтора");
    await expect(expand).toHaveAccessibleDescription("2 подхода · 60–80 кг · 24 повтора");
    await expect(weight).toBeHidden();
    await page.getByRole("link", { name: "Добавить упражнение" }).click();
    await addExercise(page, "Бег");
    await expect(expand).toBeVisible();
    await page.getByLabel(/Время, мин, «Бег»/).fill("20");
    await page.getByLabel(/Дистанция, км, «Бег»/).fill("3,2");
    await button("Отметить бег выполненным").click();
    await button("Свернуть упражнение «Бег», позиция 2").click();
    await expect(preview("Бег").locator("svg")).toBeVisible();
    await page.setViewportSize({ width: 1280, height: 900 });
    await expand.press("Enter");
    await expect(weight).toHaveValue("60");
    await expect(page.getByLabel(/Повторения, подход 1/)).toHaveValue("12");
    await expect(page.getByLabel(/Вес, кг, подход 2/)).toHaveValue("80");
    await expect(done.first()).toBeChecked();
    await expect(done.last()).toBeChecked();
    await weight.fill("65");
    await fold.click();
    await expect(expand).toContainText("2 подхода · 65–80 кг · 24 повтора");
    await expect(page.getByRole("progressbar")).toContainText("2 / 2");
    const run = button("Раскрыть упражнение «Бег», позиция 2");
    await expect(run).toContainText("20 мин · 3,2 км");
    await run.click();
    await expect(page.getByLabel(/Дистанция, км, «Бег»/)).toHaveValue("3,2");
    await expect(button("Снять отметку выполнения «Бег», позиция 2")).toBeVisible();
    await expand.click();
    await expect(weight).toHaveValue("65");
    await expect(done.first()).toBeChecked();
    for (const name of [squat, "Бег"]) {
      await removeExercise(page, name);
      await page.getByRole("dialog").getByRole("button", { name: "Удалить" }).click();
      await expect(page.getByText("Изменения сохранены")).toBeVisible();
    }
  });

  test("keeps details open on desktop and lets the athlete toggle them on mobile", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("link", { name: "Открыть каталог" }).click();
    await addExercise(page, "Приседания");
    const list = page.getByRole("list", { name: "Упражнения" });
    const add = page.getByRole("link", { name: "Добавить упражнение" });
    const header = page.locator("header");
    const toggle = header.getByRole("button", { name: "Название, дата и заметки" });
    const notes = page.getByLabel("Заметки", { exact: true });
    const saved = page.getByText("Изменения сохранены");
    await expect(saved).toBeVisible();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(notes).toBeHidden();
    await expect(toggle).toBeVisible();
    await expect(header.getByRole("button", { name: "Таймер отдыха" })).toBeVisible();
    const first = (await list.boundingBox())!;
    expect(first.y).toBeLessThanOrEqual(265);
    expect((await saved.boundingBox())!.y).toBeLessThan(first.y);
    await expect(add).toBeInViewport({ ratio: 1 });
    expect((await add.boundingBox())!.y).toBeGreaterThan(740);
    await toggle.click();
    await expect(notes).toBeVisible();
    expect((await notes.boundingBox())!.y).toBeLessThan((await list.boundingBox())!.y);
    const date = page.getByLabel("Дата", { exact: true });
    const originalDate = await date.inputValue();
    await date.clear();
    await toggle.click();
    await expect(page.getByRole("main").getByRole("alert")).toHaveText("Укажите дату тренировки.");
    await toggle.click();
    await date.fill(originalDate);
    await page.route("**/workouts/*/details", (route) => route.abort(), { times: 1 });
    await notes.fill("Техника");
    await toggle.click();
    await expect(notes).toBeHidden();
    await page.getByRole("button", { name: "Повторить", exact: true }).click();
    await expect(saved).toBeVisible();
    await toggle.click();
    await expect(notes).toHaveValue("Техника");
    await toggle.click();
    await expect(notes).toBeHidden();
    const cancel = page.getByRole("button", { name: "Отменить тренировку" });
    const name = page.getByLabel("Название тренировки");
    for (const width of [1024, 1440]) {
      await page.setViewportSize({ width, height: width === 1024 ? 768 : 900 });
      await expect(toggle).toHaveCount(0);
      await expect(add).toBeInViewport({ ratio: 1 });
      await expect(notes).toHaveValue("Техника");
      const box = (await list.boundingBox())!;
      for (const control of [saved, name, date, notes, cancel, add]) {
        await expect(control).toBeInViewport({ ratio: 1 });
        expect((await control.boundingBox())!.x).toBeGreaterThan(box.x + box.width);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
    await page.reload();
    await expect(cancel).toBeEnabled();
    await cancel.click();
    await page.getByRole("button", { name: "Продолжить запись" }).click();
    await expect(notes).toHaveValue("Техника");
    await page.route(
      "**/workouts/*/details",
      (route) => route.fulfill({ status: 400, json: { code: "invalid_request" } }),
      { times: 1 },
    );
    await notes.fill("Проверить");
    await notes.blur();
    await expect(page.getByRole("main").getByRole("alert")).toContainText("Проверьте название");
    await expect(notes).toHaveValue("Проверить");
    await notes.fill("Техника");
    await notes.blur();
    await expect(saved).toBeVisible();
    await removeExercise(page);
    await expect(page.getByText("Пока нет упражнений")).toBeVisible();
    await expect(toggle).toHaveCount(0);
    await expect(notes).toHaveValue("Техника");
    await expect(saved).toBeVisible();
  });

  test("saves the entire selection once, including a new personal exercise", async ({ page }) => {
    await page.getByRole("link", { name: "Открыть каталог" }).click();
    const writes: string[] = [];
    page.on("request", (request) => {
      if (request.method() === "PUT" && request.url().endsWith("/exercises"))
        writes.push(request.url());
    });
    await page.getByRole("button", { name: "Выбрать упражнение «Приседания»" }).click();
    await page.getByRole("button", { name: "Создать упражнение" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Название").fill("Бег по лестнице");
    await dialog.getByRole("radio", { name: "Кардио" }).check();
    await dialog.getByRole("button", { name: "Создать и выбрать" }).click();
    await expect(page.getByText("Выбрано 2")).toBeVisible();
    expect(writes).toHaveLength(0);
    await page.getByRole("button", { name: "Добавить в тренировку" }).click();
    const saved = page.getByText("Изменения сохранены");
    await expect(saved).toBeVisible();
    await page.reload();
    const list = page.getByRole("list", { name: "Упражнения" });
    await expect(list.locator("strong")).toHaveText(["Приседания", "Бег по лестнице"]);
    expect(writes).toHaveLength(1);
    await removeExercise(page, "Бег по лестнице");
    await removeExercise(page, "Приседания");
    await expect(saved).toBeVisible();
  });

  test("reveals only the newly added occurrence above the bottom actions", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.getByRole("link", { name: "Открыть каталог" }).click();
    await addExercise(page, "Приседания");
    const list = page.getByRole("list", { name: "Упражнения" });
    const blocks = list.getByRole("listitem");
    const addSet = list.getByRole("button", { name: /Добавить подход/ });
    const more = page.getByRole("link", { name: "Добавить упражнение" });
    const saved = page.getByText("Изменения сохранены");
    for (let i = 0; i < 10; i++) await addSet.click();
    await expect(saved).toBeVisible();
    const progress = page.locator("header").getByRole("progressbar");
    await expect(progress).toContainText("0 / 10");
    await expect(progress).toContainText("подходов");
    await more.click();
    await addExercise(page, "Приседания");
    await expect(blocks).toHaveCount(2);
    await expect(saved).toBeVisible();
    await expect
      .poll(async () => {
        const box = (await blocks.last().boundingBox())!;
        return box.y >= 0 && box.y + box.height < (await more.boundingBox())!.y;
      })
      .toBe(true);
    await expect(page.locator("input:focus, textarea:focus")).toHaveCount(0);
    await expect(blocks.first().getByRole("checkbox")).toHaveCount(10);
    await page.evaluate(() => window.scrollTo(0, 0));
    await list.getByLabel(/Повторения, подход 1 «/).fill("8");
    await expect(saved).toBeVisible();
    await expect(blocks.last()).not.toBeInViewport();
    await expect(more).toBeInViewport();
    await more.click();
    await page.getByRole("link", { name: "Закрыть и вернуться к тренировке" }).click();
    await expect(blocks).toHaveCount(2);
    await expect(blocks.last()).not.toBeInViewport();
    const handle = list.getByRole("button", { name: /Изменить порядок/ }).first();
    const hint = blocks.first().getByRole("note");
    // Measure the initial drag away from the auto-scroll zone above the action bar.
    await handle.evaluate((button) => button.scrollIntoView({ block: "center" }));
    const start = (await handle.boundingBox())!;
    const hintY = (await hint.boundingBox())!.y;
    await page.mouse.move(start.x + 20, start.y + 20);
    await page.mouse.down();
    for (const shift of [12, 24]) {
      await page.mouse.move(start.x + 20, start.y + 20 + shift);
      await expect.poll(async () => (await handle.boundingBox())!.y).toBe(start.y + shift);
      expect((await hint.boundingBox())!.y).toBe(hintY + shift);
    }
    await page.mouse.move(start.x + 20, (await more.boundingBox())!.y - 24, { steps: 6 });
    await expect(blocks.last()).toBeInViewport({ ratio: 1 });
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await page.setViewportSize({ width: 1024, height: 480 });
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(more).toBeInViewport();
    await expect(saved).toBeInViewport();
    await page.getByRole("button", { name: "Отменить тренировку" }).scrollIntoViewIfNeeded();
    await expect(more).toBeInViewport({ ratio: 1 });
    await exerciseActions(page).last().click();
    await list.getByRole("button", { name: /Убрать из тренировки/ }).click();
    await removeExercise(page);
    await page.getByRole("dialog").getByRole("button", { name: "Удалить" }).click();
    await expect(saved).toBeVisible();
    await expect(progress).toHaveCount(0);
  });

  test("keeps a failed draft through navigation and checks for a lost reply before retry", async ({
    page,
  }) => {
    const notes = page.getByLabel("Заметки", { exact: true });
    const retry = page.getByRole("button", { name: "Повторить", exact: true });
    const requests: string[] = [];
    page.on("request", (request) => {
      if (request.url().endsWith("/details") || request.url().endsWith(endpoint + "/active"))
        requests.push(request.method());
    });
    await page.route("**/workouts/*/details", (route) => route.abort(), { times: 1 });
    await notes.fill("Была пауза");
    await notes.blur();
    await expect(retry).toBeVisible();
    await page.getByRole("link", { name: "Открыть каталог" }).click();
    await page.getByRole("link", { name: "Вернуться к записи" }).click();
    await expect(notes).toHaveValue("Была пауза");
    await page.getByRole("link", { name: "Свернуть" }).click();
    await page.getByRole("link", { name: "Продолжить тренировку" }).click();
    await expect(notes).toHaveValue("Была пауза");
    await retry.click();
    await expect(page.getByText("Изменения сохранены")).toBeVisible();
    expect(requests).toEqual(["PUT", "GET", "PUT"]);
    await page.route(
      "**/workouts/*/details",
      async (route) => {
        const response = await route.fetch();
        expect(response.status()).toBe(200);
        await route.abort();
      },
      { times: 1 },
    );
    await notes.fill("И ещё один подход");
    await notes.blur();
    await expect(retry).toBeVisible();
    await retry.click();
    await expect(page.getByText("Изменения сохранены")).toBeVisible();
    expect(requests.slice(3)).toEqual(["PUT", "GET"]);
    await page.reload();
    await expect(notes).toHaveValue("И ещё один подход");
  });

  test("shows the unsaved workout in the picker and leaves it intact on close", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    const name = "Т".repeat(100);
    await page.route("**/workouts/*/details", (route) => route.abort());
    await page.getByLabel("Название тренировки").fill(name);
    await page.getByLabel("Дата", { exact: true }).fill("2024-02-29");
    await page.getByLabel("Дата", { exact: true }).blur();
    await expect(page.getByRole("button", { name: "Повторить", exact: true })).toBeVisible();
    await page.getByRole("link", { name: "Открыть каталог" }).click();
    const card = page.getByRole("complementary", { name: "Запись тренировки" });
    await expect(card.getByRole("heading")).toHaveText(name);
    await expect(card.locator("time")).toHaveAttribute("datetime", "2024-02-29");
    await page.getByRole("button", { name: "Выбрать упражнение «Бег»" }).click();
    await expect(card).toContainText("Бег");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(1024);
    await page.getByRole("link", { name: "Закрыть и вернуться к тренировке" }).click();
    await expect(page.getByLabel("Название тренировки")).toHaveValue(name);
    await expect(page.getByLabel("Дата", { exact: true })).toHaveValue("2024-02-29");
    await expect(page.getByText("Пока нет упражнений")).toBeVisible();
  });

  test("recovers from a rejected edit and only warns on unload while unsaved", async ({ page }) => {
    const name = page.getByLabel("Название тренировки");
    const warns = () =>
      page.evaluate(() => !window.dispatchEvent(new Event("beforeunload", { cancelable: true })));
    expect(await warns()).toBe(false);
    await page.route(
      "**/workouts/*/details",
      (route) => route.fulfill({ status: 400, json: { code: "invalid_request" } }),
      { times: 1 },
    );
    await name.fill("Правки");
    await name.blur();
    await expect(page.getByRole("main").getByRole("alert")).toContainText("Проверьте название");
    expect(await warns()).toBe(true);
    await name.fill("Исправлено");
    await name.blur();
    await expect(page.getByText("Изменения сохранены")).toBeVisible();
    expect(await warns()).toBe(false);
  });

  test("two devices resolve concurrent edits explicitly", async ({ page, browser }) => {
    const other = await browser.newPage({
      ...testOptions,
      timezoneId: "America/Los_Angeles",
      viewport: { width: 390, height: 844 },
    });
    try {
      await other.context().addCookies(account.cookies);
      await other.goto(path);
      const desktop = page.getByLabel("Название тренировки");
      const phone = other.getByLabel("Название тренировки");
      const saved = page.getByText("Изменения сохранены");
      await expect(phone).toHaveValue(await desktop.inputValue());
      await desktop.fill("Тренировка дома");
      await desktop.blur();
      await expect(saved).toBeVisible();
      await phone.fill("В зале");
      await phone.blur();
      await expect(other.getByRole("main").getByRole("alert")).toContainText(
        "на другом устройстве",
      );
      await expect(other.locator("dd")).toHaveText(["В зале", "Тренировка дома"]);
      const review = other.getByRole("button", { name: "Сверить изменения" });
      await review.click();
      await expect(other.getByRole("dialog").locator("dd")).toHaveText([
        "В зале",
        "Тренировка дома",
      ]);
      await expect(phone).toHaveValue("В зале");
      await other.getByRole("button", { name: "Загрузить из аккаунта" }).click();
      await expect(phone).toHaveValue("Тренировка дома");
      await desktop.fill("Утро");
      await desktop.blur();
      await expect(saved).toBeVisible();
      await phone.fill("Вечер");
      await phone.blur();
      await review.click();
      const save = other.getByRole("button", { name: "Сохранить мои изменения" });
      // Another edit arrives while the phone still shows the previous comparison.
      const latest = "Д".repeat(100);
      await desktop.fill(latest);
      await desktop.blur();
      await expect(saved).toBeVisible();
      await save.click();
      await expect(other.locator("dd")).toHaveText(["Вечер", latest]);
      await other.setViewportSize({ width: 320, height: 568 });
      const notes = other.getByLabel("Заметки", { exact: true });
      const original = await notes.inputValue();
      await notes.fill("Длинная заметка. ".repeat(50));
      await review.click();
      const dialog = other.getByRole("dialog");
      await expect(dialog.getByRole("heading", { name: "Заметки" })).toBeVisible();
      expect(
        await dialog.evaluate(
          (el) => el.scrollWidth === el.clientWidth && el.scrollHeight > el.clientHeight,
        ),
      ).toBe(true);
      await dialog.getByRole("button", { name: "Вернуться к тренировке" }).click();
      await notes.fill(original);
      await review.click();
      await save.click();
      await expect(other.getByText("Изменения сохранены")).toBeVisible();
      await page.reload();
      await expect(desktop).toHaveValue("Вечер");
    } finally {
      await other.close();
    }
  });

  for (const width of [390, 1280]) {
    test(`keeps the bodyweight label and explains extra weight through reload at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.getByRole("link", { name: "Открыть каталог" }).click();
      await page.getByRole("searchbox").fill("подтяг");
      await editFilters(page, () => chooseGroup(page, "Спина"));
      const technique = page.getByRole("button", {
        name: "Показать технику упражнения «Подтягивания»",
      });
      await expect(technique.getByText("Свой вес · Спина")).toBeVisible();
      await addExercise(page, "Подтягивания");
      const badge = page.getByText("Свой вес", { exact: true });
      await expect(badge).toBeVisible();
      const hint = page.getByRole("note");
      const heading = page.getByText("+ кг", { exact: true });
      await expect(hint).toHaveCount(0);
      await page.getByRole("button", { name: /Добавить подход/ }).click();
      await expect(heading).toBeVisible();
      await expect(hint.getByText("Дополнительный вес")).toBeVisible();
      await expect(hint).toHaveCSS("margin-top", "12px");
      await expect(hint.getByText(extraWeightHint)).toBeVisible();
      const weight = page.getByRole("textbox", {
        name: "Дополнительный вес, кг, подход 1 «Подтягивания», позиция 1",
      });
      await expect(weight).toHaveAccessibleDescription(extraWeightHint);
      await expect(weight).toHaveAttribute("placeholder", "0");
      await expect(weight).toHaveValue("");
      await expect(page.getByLabel(/Повторения, подход 1/)).toHaveAccessibleDescription("");
      await expect(page.getByText("Изменения сохранены")).toBeVisible();
      await page.reload();
      await expect(weight).toBeEnabled();
      await expect(badge).toBeVisible();
      await expect(weight).toHaveValue("");
      await expect(weight).toHaveAccessibleDescription(extraWeightHint);
      await expect(technique).toHaveAccessibleDescription("Свой вес Спина");
      const titleBox = await page.getByText("Подтягивания", { exact: true }).boundingBox();
      const badgeBox = await badge.boundingBox();
      expect(badgeBox!.y).toBeLessThan(titleBox!.y + titleBox!.height);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      await page.getByRole("button", { name: /Удалить подход/ }).click();
      await expect(hint).toHaveCount(0);
      await expect(heading).toHaveCount(0);
      await removeExercise(page, "Подтягивания");
      await expect(page.getByText("Изменения сохранены")).toBeVisible();
    });
  }

  test("rest starts only for newly marked sets, from the checkbox or primary action", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.getByRole("link", { name: "Открыть каталог" }).click();
    await addExercise(page, "Приседания");
    const options = page.getByRole("button", { name: "Таймер отдыха" });
    const timer = page.getByRole("timer");
    const mark = page.getByRole("checkbox", { name: /Выполнен подход 1/ });
    await page.getByRole("button", { name: /Добавить подход/ }).click();
    await page.getByLabel(/Повторения, подход 1/).fill("12");
    await mark.check();
    await expect(timer).toHaveCount(0);
    await options.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("radio", { name: "01:00" })).toBeChecked();
    const auto = dialog.getByRole("checkbox", { name: "Автозапуск после подхода" });
    await expect(auto).not.toBeChecked();
    await dialog.getByRole("radio", { name: "01:30" }).click();
    await auto.check();
    await dialog.getByRole("button", { name: "Сохранить" }).click();
    const saved = page.getByText("Изменения сохранены");
    await expect(saved).toBeVisible();
    await page.clock.install();
    await page.reload();
    await expect(mark).toBeEnabled();
    await expect(mark).toBeChecked();
    await expect(timer).toHaveCount(0);
    await mark.uncheck();
    await expect(timer).toHaveCount(0);
    await expect(saved).toBeVisible();
    await page.clock.pauseAt(new Date(Date.now() + 60_000));
    const pulses = await recordVibrations(page);
    const signal = page.getByText("Отдых окончен", { exact: true });
    await page.getByRole("button", { name: "Отметить подход 1" }).click();
    expect(await pulses.jsonValue()).toEqual([30]);
    await expect(timer).toHaveText("01:30");
    await expect(timer).toBeInViewport();
    const panel = page.getByRole("region", { name: "Отдых" });
    await expect(panel).toHaveCSS("height", "112px");
    await page.clock.runFor(50);
    await expect(saved).toBeVisible();
    await mark.uncheck();
    await expect(timer).toHaveCount(0);
    expect(await pulses.jsonValue()).toEqual([30]);
    await page.setViewportSize({ width: 1024, height: 768 });
    await mark.check();
    expect(await pulses.jsonValue()).toEqual([30, 30]);
    await expect(timer).toHaveText("01:30");
    await expect(panel).toHaveCSS("height", "112px");
    await expect(panel).toBeInViewport({ ratio: 1 });
    await page.clock.runFor(50);
    await expect(saved).toBeVisible();
    await page.clock.fastForward(17_950);
    await expect(timer).toHaveText("01:12");
    await page.getByRole("button", { name: "Пауза" }).click();
    await page.getByRole("button", { name: "+30 секунд" }).click();
    await page.clock.fastForward(5000);
    await expect(timer).toHaveText("01:42");
    await page.getByRole("button", { name: "Продолжить", exact: true }).click();
    await page.clock.fastForward(2000);
    await expect(timer).toHaveText("01:40");
    await page.getByRole("button", { name: "Пропустить" }).click();
    await expect(timer).toHaveCount(0);
    await expect(mark).toBeChecked();
    await page.clock.fastForward(110_000);
    await expect(signal).toHaveCount(0);
    expect(await pulses.jsonValue()).toEqual([30, 30]);
    await mark.uncheck();
    await mark.check();
    await page.clock.runFor(50);
    await expect(saved).toBeVisible();
    await page.clock.fastForward(90_000);
    await expect(timer).toHaveCount(0);
    await expect(signal).toBeVisible();
    await expect(panel).toContainText("00:00");
    await expect(panel).toHaveCSS("height", "112px");
    await page.clock.fastForward(5000);
    await page.setViewportSize({ width: 320, height: 640 });
    await expect(panel).toBeInViewport({ ratio: 1 });
    await panel.getByRole("button", { name: "К тренировке" }).click();
    await expect(signal).toHaveCount(0);
    await expect(mark).toBeChecked();
    expect(await pulses.jsonValue()).toEqual([30, 30, 30, 180]);
    await mark.uncheck();
    await mark.check();
    await options.click();
    await auto.uncheck();
    await dialog.getByRole("button", { name: "Сохранить" }).click();
    await expect(timer).toHaveCount(0);
    await mark.uncheck();
    await mark.check();
    await expect(timer).toHaveCount(0);
    expect(await pulses.jsonValue()).toEqual([30, 30, 30, 180, 30, 30]);
    await page.clock.resume();
    await removeExercise(page);
    await dialog.getByRole("button", { name: "Удалить" }).click();
    await expect(saved).toBeVisible();
  });

  test("finished rest opens the next set without marking it even without vibration support", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("link", { name: "Открыть каталог" }).click();
    await addExercise(page, "Жим штанги лёжа");
    const saved = page.getByText("Изменения сохранены");
    const marks = page.getByRole("checkbox", { name: /Выполнен подход/ });
    const reps = page.getByLabel(/Повторения, подход/);
    for (let i = 0; i < 3; i++) {
      await page.getByRole("button", { name: /Добавить подход/ }).click();
      await page
        .getByLabel(/Вес, кг, подход/)
        .nth(i)
        .fill("80");
      await reps.nth(i).fill("10");
    }
    await marks.first().check();
    await page.getByRole("button", { name: "Таймер отдыха" }).click();
    await page.getByRole("checkbox", { name: "Автозапуск после подхода" }).check();
    await page.getByRole("dialog").getByRole("button", { name: "Сохранить" }).click();
    await expect(saved).toBeVisible();
    await page.clock.install();
    await page.reload();
    await expect(marks.first()).toBeEnabled();
    await page.evaluate(() => {
      Object.defineProperty(navigator, "vibrate", { value: undefined });
    });
    await page.clock.pauseAt(new Date(Date.now() + 60_000));
    await marks.nth(1).check();
    await expect(marks.nth(1)).toBeChecked();
    await page.clock.runFor(50);
    await expect(saved).toBeVisible();
    await page.clock.fastForward(18_000);
    await page.getByRole("button", { name: "Пауза" }).click();
    await page.getByRole("button", { name: "+30 секунд" }).click();
    await page.clock.fastForward(60_000);
    await expect(page.getByRole("timer")).toHaveText("01:12");
    await page.getByRole("button", { name: "Продолжить", exact: true }).click();
    await page.clock.fastForward(71_000);
    await expect(page.getByRole("timer")).toHaveText("00:01");
    await page.clock.fastForward(1000);
    const panel = page.getByRole("region", { name: "Отдых" });
    await expect(panel).toContainText("Отдых окончен");
    await expect(panel).toContainText("80 кг × 10");
    await expect(panel).toHaveCSS("height", "112px");
    await panel.getByRole("button", { name: "К подходу 3" }).click();
    await expect(panel).toHaveCount(0);
    await expect(reps.last()).toBeFocused();
    await expect(marks.last()).not.toBeChecked();
    await page.clock.resume();
    await removeExercise(page);
    await page.getByRole("dialog").getByRole("button", { name: "Удалить" }).click();
    await expect(saved).toBeVisible();
  });

  test("the main action focuses the missing field and marks the third set", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("link", { name: "Открыть каталог" }).click();
    await addExercise(page, "Приседания");
    const add = page.getByRole("button", { name: /Добавить подход/ });
    const more = page.getByRole("link", { name: "Добавить упражнение" });
    const saved = page.getByText("Изменения сохранены");
    const done = page.getByRole("checkbox");
    const reps = page.getByLabel(/Повторения, подход/);
    await expect(more).toHaveAttribute("data-variant", "primary");
    for (let i = 0; i < 2; i++) {
      await add.click();
      await reps.nth(i).fill("12");
      await done.nth(i).check();
    }
    await add.click();
    const enter = page.getByRole("button", { name: "Ввести подход 3" });
    const mark = page.getByRole("button", { name: "Отметить подход 3" });
    const weight = page.getByLabel(/Дополнительный вес, кг, подход 3/);
    await expect(more).toHaveAttribute("data-variant", "secondary");
    for (const width of [320, 390, 1024, 1440]) {
      await page.setViewportSize({ width, height: width === 320 ? 568 : 844 });
      await page.evaluate(() => window.scrollTo(0, 0));
      await expect(enter).toBeInViewport({ ratio: 1 });
      await enter.click();
      await expect(weight).toBeFocused();
      await expect(weight).toBeInViewport({ ratio: 1 });
      const field = (await weight.boundingBox())!;
      const bar = (await more.boundingBox())!;
      if (width < 1024) expect(field.y + field.height).toBeLessThan(bar.y);
      else expect(field.x + field.width).toBeLessThan(bar.x);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
    await weight.fill("80");
    await enter.click();
    await expect(reps.last()).toBeFocused();
    await reps.last().fill("10");
    await mark.click();
    await expect(done.last()).toBeChecked();
    await expect(page.getByRole("progressbar")).toContainText("3 / 3");
    await expect(mark).toHaveCount(0);
    await expect(more).toHaveAttribute("data-variant", "secondary");
    await expect(saved).toBeVisible();
    await page.reload();
    await expect(done.last()).toBeChecked();
    await expect(reps.last()).toHaveValue("10");
    await expect(weight).toHaveValue("80");
    await removeExercise(page);
    await page.getByRole("dialog").getByRole("button", { name: "Удалить" }).click();
    await expect(saved).toBeVisible();
  });

  test("a set needs reps to be marked and stays editable after completion", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.getByRole("link", { name: "Открыть каталог" }).click();
    await addExercise(page, "Приседания");
    const header = page.locator("header");
    const progress = header.getByRole("progressbar", { name: "Выполненные подходы" });
    await expect(progress).toHaveCount(0);
    await page.getByRole("button", { name: /Добавить подход/ }).click();
    await expect(progress).toContainText("0 / 1");
    await expect(progress).toHaveAttribute("aria-valuetext", "Выполнено 0 из 1 подхода");
    const pencil = (await header
      .getByRole("button", { name: "Название, дата и заметки" })
      .boundingBox())!;
    const collapse = (await header.getByRole("link", { name: "Свернуть" }).boundingBox())!;
    expect(pencil.y).toBe(collapse.y);
    expect(pencil.x + pencil.width).toBeLessThanOrEqual(collapse.x);
    const title = (await header.getByRole("heading").boundingBox())!;
    const ring = (await progress.boundingBox())!;
    expect(ring).toMatchObject({ width: 76, height: 76 });
    expect(ring.x).toBeGreaterThan(title.x + title.width);
    const done = page.getByRole("checkbox", { name: "Выполнен подход 1 «Приседания», позиция 1" });
    const weight = page.getByLabel(/Дополнительный вес, кг, подход 1/);
    const reps = page.getByLabel(/Повторения, подход 1/);
    const saved = page.getByText("Изменения сохранены");
    const enter = page.getByRole("button", { name: "Ввести подход 1" });
    const mark = page.getByRole("button", { name: "Отметить подход 1" });
    const pulses = await recordVibrations(page);
    await expect(done).toBeDisabled();
    await reps.fill("0");
    await expect(done).toBeDisabled();
    await enter.click();
    await expect(reps).toBeFocused();
    await reps.fill("12");
    await weight.fill("-1");
    await expect(done).toBeDisabled();
    await enter.click();
    await expect(weight).toBeFocused();
    await weight.fill("");
    await expect(done).toBeEnabled();
    await expect(mark).toBeEnabled();
    await weight.blur();
    await expect(saved).toBeVisible();
    expect(await pulses.jsonValue()).toEqual([]);
    await page.route("**/workouts/*/exercises", (route) => route.abort(), { times: 1 });
    await mark.press("Space");
    await expect(done).toBeChecked();
    expect(await pulses.jsonValue()).toEqual([30]);
    await expect(mark).toHaveCount(0);
    const retry = page.getByRole("button", { name: "Повторить", exact: true });
    await expect(retry).toBeVisible();
    await expect(progress).toContainText("1 / 1");
    await retry.click();
    await expect(saved).toBeVisible();
    expect(await pulses.jsonValue()).toEqual([30]);
    await page.reload();
    await expect(done).toBeEnabled();
    await expect(done).toBeChecked();
    await expect(progress).toHaveAttribute("aria-valuenow", "1");
    await expect(weight).toHaveValue("");
    await expect(reps).toHaveValue("12");
    expect(await done.boundingBox()).toMatchObject({ width: 44, height: 44 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);

    await weight.fill("2,5");
    await reps.fill("10");
    await expect(done).toBeChecked();
    await done.uncheck();
    await expect(progress).toContainText("0 / 1");
    await expect(saved).toBeVisible();
    await page.reload();
    await expect(done).not.toBeChecked();
    await expect(weight).toHaveValue("2,5");
    await expect(reps).toHaveValue("10");
    await expect(mark).toBeEnabled();
    await done.press("Space");
    await expect(mark).toHaveCount(0);
    await expect(progress).toContainText("1 / 1");
    await reps.fill("");
    await expect(done).not.toBeChecked();
    await expect(progress).toContainText("0 / 1");
    await expect(done).toBeDisabled();
    await expect(enter).toBeVisible();
    await expect(saved).toBeVisible();
    await page.reload();
    await expect(done).not.toBeChecked();
    await expect(reps).toHaveValue("");
    await removeExercise(page, "Приседания");
    await page.getByRole("dialog").getByRole("button", { name: "Удалить" }).click();
    await expect(saved).toBeVisible();
  });

  test("copies a strength set just below the source without marking it", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("link", { name: "Открыть каталог" }).click();
    await addExercise(page, "Жим штанги лёжа");
    const saved = page.getByText("Изменения сохранены");
    const progress = page.getByRole("progressbar");
    const copy = page.getByRole("button", { name: /Копировать подход 1 «Жим штанги лёжа»/ });
    const original = page.getByLabel(/Повторения, подход 1/);
    const second = page.getByLabel(/Повторения, подход 2/);
    await page.getByRole("button", { name: /Добавить подход/ }).click();
    await page.getByLabel(/Вес, кг, подход 1/).fill("80");
    await original.fill("10");
    await page.getByRole("checkbox").check();
    await expect(progress).toContainText("1 / 1");
    await expect(copy).toBeVisible();
    await copy.click();
    await expect(page.getByLabel(/Вес, кг, подход 2/)).toHaveValue("80");
    await expect(second).toHaveValue("10");
    await expect(page.getByRole("checkbox", { name: /Выполнен подход 2/ })).not.toBeChecked();
    await second.fill("8");
    await second.blur();
    await expect(saved).toBeVisible();
    await page.reload();
    await expect(original).toHaveValue("10");
    await expect(second).toHaveValue("8");
    await expect(page.getByRole("checkbox", { name: /Выполнен подход 1/ })).toBeChecked();
    await expect(progress).toContainText("1 / 2");

    await page.setViewportSize({ width: 1280, height: 900 });
    await copy.click();
    await expect(second).toHaveValue("10");
    await expect(page.getByLabel(/Повторения, подход 3/)).toHaveValue("8");
    await expect(progress).toContainText("1 / 3");
    await removeExercise(page, "Жим штанги лёжа");
    await page.getByRole("dialog").getByRole("button", { name: "Удалить" }).click();
    await expect(saved).toBeVisible();
  });

  test("sets follow their own block and deleting the last set keeps the exercise", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    const saved = page.getByText("Изменения сохранены");
    const dialog = page.getByRole("dialog");
    const add = page.getByRole("button", { name: /Добавить подход «Приседания»/ });
    const weights = page.getByLabel(/Дополнительный вес, кг, подход/);
    const reps = page.getByLabel(/Повторения, подход/);
    const remove = page.getByRole("button", { name: /Удалить подход/ });
    const confirm = dialog.getByRole("button", { name: "Удалить", exact: true });
    for (let i = 0; i < 2; i++) {
      await page.getByRole("link", { name: /Открыть каталог|Добавить упражнение/ }).click();
      await addExercise(page, "Приседания");
      await expect(add).toHaveCount(i + 1);
      await expect(saved).toBeVisible();
    }
    await expect(weights).toHaveCount(0);
    await add.first().click();
    await weights.first().fill("-1");
    await reps.first().fill("1.5");
    await reps.first().blur();
    await expect(weights.first()).toHaveAttribute("aria-invalid", "true");
    await expect(weights.first()).toHaveAccessibleDescription(
      `${extraWeightHint} Вес от 0 кг, до трёх знаков после запятой.`,
    );
    await expect(reps.first()).toHaveAttribute("aria-invalid", "true");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    await weights.first().fill("62.5");
    await reps.first().fill("8");
    await add.first().click();
    await reps.nth(1).fill("12");
    const done = page.getByRole("checkbox", { name: /Выполнен подход/ });
    await page.getByRole("button", { name: "Отметить подход 2" }).click();
    await expect(done.nth(1)).toBeChecked();
    await expect(done.first()).not.toBeChecked();
    const mark = page.getByRole("button", { name: "Отметить подход 1" });
    const enter = page.getByRole("button", { name: "Ввести подход 1" });
    await expect(mark).toBeVisible();
    await add.last().click();
    await expect(page.getByText(extraWeightHint)).toHaveCount(2);
    await expect(enter).toBeVisible();
    await weights.nth(1).fill("20");
    await expect(enter).toHaveAccessibleDescription("«Приседания», позиция 2");
    const progress = page.locator("header").getByRole("progressbar");
    await expect(progress).toContainText("1 / 3");
    await expect(progress).toContainText("подхода");
    await page
      .getByRole("button", { name: /Изменить порядок/ })
      .first()
      .press("ArrowDown");
    await expect(enter).toHaveAccessibleDescription("«Приседания», позиция 1");
    await enter.click();
    await expect(weights.first()).toBeFocused();
    await expect(saved).toBeVisible();
    await page.reload();
    await expect(weights).toHaveCount(3);
    await expect(weights.first()).toHaveValue("");
    await expect(reps.first()).toHaveValue("");
    await expect(weights.nth(1)).toHaveValue("62,5");
    await expect(reps.nth(1)).toHaveValue("8");
    await expect(reps.last()).toHaveValue("12");
    await expect(done.first()).not.toBeChecked();
    await expect(done.nth(1)).not.toBeChecked();
    await expect(done.last()).toBeChecked();
    await expect(progress).toContainText("1 / 3");
    await remove.first().click();
    await expect(weights).toHaveCount(2);
    await expect(page.getByText(extraWeightHint)).toHaveCount(1);
    await expect(mark).toBeVisible();
    await expect(progress).toContainText("1 / 2");
    await remove.first().click();
    await dialog.getByRole("button", { name: "Отмена" }).click();
    await expect(weights.first()).toHaveValue("62,5");
    await remove.first().click();
    await confirm.click();
    await expect(page.getByLabel(/Повторения, подход 1/)).toHaveValue("12");
    await expect(done).toBeChecked();
    await expect(progress).toContainText("1 / 1");
    await expect(saved).toBeVisible();

    await page.setViewportSize({ width: 390, height: 844 });
    await remove.click();
    await confirm.click();
    await expect(progress).toHaveCount(0);
    await expect(add.last()).toBeFocused();
    await expect(saved).toBeVisible();
    await page.reload();
    await expect(add).toHaveCount(2);
    await expect(weights).toHaveCount(0);
    await add.first().click();
    await weights.fill("0");
    await weights.blur();
    await expect(saved).toBeVisible();
    await page.reload();
    await expect(weights).toHaveValue("0");
    await removeExercise(page, "Приседания");
    await confirm.click();
    await expect(saved).toBeVisible();
    await page.reload();
    await expect(add).toHaveCount(1);
    await expect(weights).toHaveCount(0);
  });

  test("archiving keeps saved sets and local edits in an active workout", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("link", { name: /Открыть каталог|Добавить упражнение/ }).click();
    const name = "Тяга с резинкой";
    const button = (label: string) => page.getByRole("button", { name: label, exact: true });
    await button("Создать упражнение").click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("button", { name: "Архивировать" })).toHaveCount(0);
    await dialog.getByLabel("Название").fill(name);
    await dialog.getByRole("combobox").selectOption("back");
    await button("Создать и добавить").click();
    await page.getByRole("button", { name: /Добавить подход «Тяга с резинкой»/ }).click();
    const weight = page.getByLabel(/Вес, кг, подход 1 .*Тяга с резинкой/);
    await expect(page.getByText("Вес, кг", { exact: true })).toBeVisible();
    await expect(page.getByText(extraWeightHint)).toHaveCount(0);
    await expect(weight).toHaveAttribute("placeholder", "—");
    const reps = page.getByLabel(/Повторения, подход 1 .*Тяга с резинкой/);
    const done = page.getByRole("checkbox", { name: /Выполнен подход 1 .*Тяга с резинкой/ });
    await weight.fill("12,5");
    await reps.fill("8");
    await done.check();
    const saved = page.getByText("Изменения сохранены");
    await expect(saved).toBeVisible();
    const before = await (await page.request.get(endpoint + "/active")).json();
    await weight.fill("15,");
    await page.getByRole("link", { name: "Свернуть" }).click();
    await page.getByRole("link", { name: "Упражнения", exact: true }).click();
    await button(`Изменить упражнение «${name}»`).click();
    await button("Архивировать").click();
    const confirm = page.getByRole("dialog", { name: "Архивировать упражнение?" });
    await expect(confirm).toHaveCSS("width", "358px");
    await confirm.getByRole("button", { name: "Архивировать" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText(name, { exact: true })).toHaveCount(0);
    expect(await (await page.request.get(endpoint + "/active")).json()).toEqual(before);

    await page.getByRole("link", { name: "Вернуться к тренировке", exact: true }).click();
    await expect(weight).toHaveValue("15,");
    await expect(reps).toHaveValue("8");
    await expect(done).toBeChecked();
    await weight.fill("15,5");
    await weight.blur();
    await expect(saved).toBeVisible();
    await page.reload();
    await expect(weight).toHaveValue("15,5");
    await expect(done).toBeChecked();
    await page.getByRole("link", { name: "Добавить упражнение" }).click();
    await page.getByRole("searchbox").fill(name);
    await expect(page.getByText("Ничего не найдено")).toBeVisible();
  });
});

test("returning from the catalog animates only the exercises just added", async ({ page }) => {
  await page.context().addCookies(draftAccount.cookies);
  await page.goto(path);
  await page.getByRole("link", { name: "Открыть каталог" }).click();
  await addExercise(page, "Бег");
  await page.getByRole("link", { name: "Добавить упражнение" }).click();
  await page.getByRole("button", { name: "Выбрать упражнение «Приседания»" }).click();
  await page.getByRole("button", { name: "Выбрать упражнение «Бег»" }).click();
  const entry = await page.evaluateHandle(() => {
    const active: boolean[] = [];
    const observer = new MutationObserver(() => {
      const rows = document.querySelectorAll("ol[aria-label='Упражнения'] > li");
      if (rows.length !== 3) return;
      observer.disconnect();
      active.push(...Array.from(rows, (row) => row.getAnimations().length > 0));
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return active;
  });
  await page.getByRole("button", { name: "Добавить в тренировку", exact: true }).click();
  await expect(page.getByRole("list", { name: "Упражнения" }).getByRole("listitem")).toHaveCount(3);
  expect(await entry.jsonValue()).toEqual([false, true, true]);
});

test("exercise movement follows the motion preference without losing focus or input", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.context().addCookies(draftAccount.cookies);
  await page.goto(path);
  await page.getByRole("link", { name: "Открыть каталог" }).click();
  await page.getByRole("button", { name: "Выбрать упражнение «Бег»" }).click();
  await addExercise(page, "Приседания");
  const list = page.getByRole("list", { name: "Упражнения" });
  const animatedRows = () =>
    list.evaluate((root) => Array.from(root.children).some((row) => row.getAnimations().length));
  expect(await animatedRows()).toBe(false);
  const handle = list.getByRole("button", { name: /Изменить порядок.*Приседания/ });
  await list.getByRole("button", { name: /Добавить подход/ }).click();
  const weight = list.getByLabel(/Дополнительный вес, кг, подход 1/);
  await weight.fill("70,");

  for (const reduced of [false, true]) {
    await page.emulateMedia({ reducedMotion: reduced ? "reduce" : "no-preference" });
    await handle.focus();
    const moving = await handle.evaluate(
      (button, key) => {
        const row = button.closest("li")!;
        return new Promise<boolean>((resolve) => {
          const observer = new MutationObserver(() => {
            observer.disconnect();
            resolve(row.getAnimations().length > 0);
          });
          observer.observe(row.parentElement!, { childList: true });
          button.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
        });
      },
      reduced ? "ArrowDown" : "ArrowUp",
    );
    expect(moving).toBe(!reduced);
    await expect(handle).toBeFocused();
    await expect(weight).toHaveValue("70,");
    await expect(list.locator("strong")).toHaveText(
      reduced ? ["Бег", "Приседания"] : ["Приседания", "Бег"],
    );
  }

  await list.getByRole("button", { name: /Убрать из тренировки.*Бег/ }).click();
  await expect(list.getByRole("listitem")).toHaveCount(1);
  expect(await animatedRows()).toBe(false);
  await expect(weight).toHaveValue("70,");
});

test("removing an exercise closes the gap while the remaining result stays editable", async ({
  page,
}) => {
  await page.context().addCookies(draftAccount.cookies);
  await page.goto(path);
  await page.getByRole("link", { name: "Открыть каталог" }).click();
  await page.getByRole("button", { name: "Выбрать упражнение «Приседания»" }).click();
  await addExercise(page, "Бег");
  const list = page.getByRole("list", { name: "Упражнения" });
  const minutes = list.getByLabel(/Время, мин/);
  await minutes.fill("15");
  const closing = await list.evaluate(async (root) => {
    const remaining = root.lastElementChild!;
    await Promise.all(remaining.getAnimations().map((animation) => animation.finished));
    const before = remaining.getBoundingClientRect().top;
    root.querySelector<HTMLButtonElement>('[aria-label^="Убрать из тренировки"]')!.click();
    await new Promise(requestAnimationFrame);
    const moving = remaining.getAnimations();
    const start = remaining.getBoundingClientRect().top;
    await Promise.all(moving.map((animation) => animation.finished));
    return { before, start, end: remaining.getBoundingClientRect().top };
  });
  expect(closing.start).toBeGreaterThan(closing.end);
  expect(closing.start).toBeLessThanOrEqual(closing.before + 1);
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await expect(minutes).toHaveValue("15");
  await minutes.fill("20");
});

test("repeat, reorder and remove individual blocks with a shared save queue", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.context().addCookies(draftAccount.cookies);
  await page.goto(path);
  const list = page.getByRole("list", { name: "Упражнения" });
  const names = list.locator("strong");
  const handles = list.getByRole("button", { name: /Изменить порядок/ });
  const saved = page.getByText("Изменения сохранены");
  const add = async (name: string) => {
    await page.getByRole("link", { name: /Открыть каталог|Добавить упражнение/ }).click();
    await addExercise(page, name);
    await expect(page).toHaveURL(path);
  };
  await add("Бег");
  await add("Приседания");
  await add("Бег");
  await expect(names).toHaveText(["Бег", "Приседания", "Бег"]);
  await handles.first().click();
  await expect(page.getByRole("button", { name: "Вверх" })).toBeDisabled();
  await page.getByRole("button", { name: "Вниз" }).click();
  await expect(names).toHaveText(["Приседания", "Бег", "Бег"]);
  await expect(handles.nth(1)).toBeFocused();
  await handles.nth(1).press("ArrowUp");
  await expect(names).toHaveText(["Бег", "Приседания", "Бег"]);
  await handles.first().press("Escape");
  await list.getByRole("button", { name: /Добавить подход/ }).click();
  const weight = list.getByLabel(/Дополнительный вес, кг, подход 1/);
  const reps = list.getByLabel(/Повторения, подход 1/);
  await weight.fill("70,");
  await page.getByRole("link", { name: "Свернуть" }).click();
  await page.getByRole("navigation").getByRole("button", { name: "Начать" }).click();
  await expect(page).toHaveURL(path);
  await expect(weight).toHaveValue("70,");
  await page.getByRole("button", { name: "Начать тренировку" }).click();
  await expect(weight).toBeFocused();
  expect((await page.request.get(endpoint + "/active")).status()).toBe(204);
  await weight.fill("70,125");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.route(
    "**" + endpoint,
    (route) => route.fulfill({ status: 400, json: { code: "invalid_request" } }),
    { times: 1 },
  );
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.getByRole("button", { name: "Начать тренировку" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toBeInViewport({ ratio: 1 });
  await page.route(
    "**" + endpoint,
    async (route) => {
      const response = await route.fetch();
      expect(response.status()).toBe(201);
      expect((await response.json()).exercises[1].sets).toEqual([
        { id: expect.any(String), weightGrams: 70125, reps: null, completed: false },
      ]);
      await route.abort();
    },
    { times: 1 },
  );
  await page.getByRole("button", { name: "Начать тренировку" }).click();
  // The original start reached the server. Keep later edits to the same set on retry.
  const retry = page.getByRole("button", { name: "Повторить", exact: true });
  await expect(retry).toBeVisible();
  await reps.fill("6");
  await retry.click();
  await expect(saved).toBeVisible();
  const before = await (await page.request.get(endpoint + "/active")).json();
  expect(before.exercises[0].id).not.toBe(before.exercises[2].id);
  expect(before.exercises[1].sets).toEqual([
    { id: expect.any(String), weightGrams: 70125, reps: 6, completed: false },
  ]);
  await page.goto("/app/exercises?from=workout");
  const runningExercise = page.getByRole("button", { name: "Показать технику упражнения «Бег»" });
  await expect(runningExercise.getByText("В тренировке ×2")).toBeVisible();
  await page.getByRole("link", { name: "Закрыть и вернуться к тренировке", exact: true }).click();
  await expect(names).toHaveText(["Бег", "Приседания", "Бег"]);
  const drag = async () => {
    // The hint can make the list taller than the space above the fixed actions.
    await handles.first().scrollIntoViewIfNeeded();
    const first = (await handles.first().boundingBox())!;
    const actions = (await page.getByRole("link", { name: "Добавить упражнение" }).boundingBox())!;
    await page.mouse.move(first.x + 15, first.y + 20);
    await page.mouse.down();
    await page.mouse.move(first.x + 15, actions.y - 20, { steps: 6 });
    await expect(list.getByRole("listitem").last()).toHaveAttribute("data-drop", "after");
  };
  await drag();
  await page.keyboard.press("Escape");
  await expect(list.locator("[data-drop]")).toHaveCount(0);
  await page.mouse.up();
  await expect(names).toHaveText(["Бег", "Приседания", "Бег"]);
  await page.route(
    "**/workouts/*/exercises",
    async (route) => {
      const response = await route.fetch();
      expect(response.status()).toBe(200);
      await route.abort();
    },
    { times: 1 },
  );
  await drag();
  await page.mouse.up();
  await expect(names).toHaveText(["Приседания", "Бег", "Бег"]);
  await page.getByRole("button", { name: "Повторить", exact: true }).click();
  await expect(saved).toBeVisible();
  const after = await (await page.request.get(endpoint + "/active")).json();
  expect(after.version).toBe(before.version + 1);
  expect(after.exercises).toEqual([before.exercises[1], before.exercises[2], before.exercises[0]]);
  const pause = Promise.withResolvers<void>();
  await page.route(
    "**/workouts/*/details",
    async (route) => {
      await pause.promise;
      await route.continue();
    },
    { times: 1 },
  );
  const details = page.getByRole("button", { name: "Название, дата и заметки" });
  await details.click();
  await page.getByLabel("Заметки", { exact: true }).fill("Два блока");
  await page.getByLabel("Заметки", { exact: true }).blur();
  await expect(page.getByText("Сохраняем изменения…")).toBeVisible();
  await removeExercise(page, "Бег");
  await handles.last().press("ArrowUp");
  pause.resolve();
  await expect(saved).toBeVisible();
  await page.reload();
  await expect(names).toHaveText(["Бег", "Приседания"]);
  await details.click();
  await expect(page.getByLabel("Заметки", { exact: true })).toHaveValue("Два блока");
  await expect(weight).toHaveValue("70,125");
  await expect(reps).toHaveValue("6");
  const final = await (await page.request.get(endpoint + "/active")).json();
  expect(final.exercises).toEqual(before.exercises.slice(0, 2));
  await add("Бег");
  await expect(saved).toBeVisible();
  await page.reload();
  await expect(names).toHaveText(["Бег", "Приседания", "Бег"]);
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect
    .poll(() =>
      names
        .nth(1)
        .evaluate(
          (element) => element.clientHeight <= parseFloat(getComputedStyle(element).lineHeight),
        ),
    )
    .toBe(true);
});

test("exercise note follows the exercise across workouts independently of results and workout notes", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.context().addCookies(account.cookies);
  const { csrfToken } = await (await page.request.get("/api/v1/auth/session")).json();
  const headers = { Origin: new URL(testOptions.baseURL!).origin, "X-CSRF-Token": csrfToken };
  async function start(repeatPress = false) {
    const response = await page.request.post(endpoint, { headers, data: { utcOffsetMinutes: 0 } });
    // The editing suite may have left its workout open. The next one must be new.
    expect(repeatPress ? [201] : [200, 201]).toContain(response.status());
    const created = await response.json();
    const results = await page.request.put(endpoint + "/" + created.id + "/exercises", {
      headers,
      data: {
        version: created.version,
        exercises: [
          {
            id: randomUUID(),
            exerciseId: "7",
            sets: [{ id: randomUUID(), weightGrams: 80000, reps: 10, completed: true }],
          },
          { id: randomUUID(), exerciseId: "33" },
          ...(repeatPress ? [{ id: randomUUID(), exerciseId: "7" }] : []),
        ],
      },
    });
    expect(results.status()).toBe(200);
    const { id, version, date } = await results.json();
    const details = await page.request.put(endpoint + "/" + id + "/details", {
      headers,
      data: { version, date, name: "Ноги", notes: "Общая заметка" },
    });
    expect(details.status()).toBe(200);
    return details.json();
  }

  const first = await start();
  await page.goto(path);
  const add = page.getByRole("button", { name: /Добавить заметку.*Жим ногами/ });
  const edit = page.getByRole("button", { name: /Изменить заметку.*Жим ногами/ });
  const dialog = page.getByRole("dialog");
  const field = dialog.getByRole("textbox");
  const save = dialog.getByRole("button", { name: "Сохранить" });
  const text = "Спинка тренажёра на 4";
  await expect(add).toBeVisible();
  const menu = page.getByRole("button", { name: "Действия упражнения «Жим ногами», позиция 1" });
  const image = page.getByRole("button", { name: "Показать технику упражнения «Жим ногами»" });
  const replace = page.getByRole("link", { name: /Заменить упражнение.*Жим ногами/ });
  const removePress = page.getByRole("button", { name: "Убрать из тренировки «Жим ногами»" });
  await expect(replace).toBeHidden();
  await expect(removePress).toBeHidden();
  await expect(add).toHaveText("");
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(menu).toBeEnabled();
    const preview = (await image.boundingBox())!;
    expect(preview.width).toBe(44);
    expect(preview.height).toBe(44);
    for (const button of [add, menu]) {
      await expect(button).toBeVisible();
      const box = (await button.boundingBox())!;
      expect(box.width).toBe(44);
      expect(box.y).toBeCloseTo(preview.y, 0);
    }
    await menu.click();
    await expect(replace).toBeVisible();
    await expect(removePress).toBeInViewport({ ratio: 1 });
    await page.keyboard.press("Escape");
    await expect(replace).toBeHidden();
    await expect(menu).toBeFocused();
  }
  await page.setViewportSize({ width: 320, height: 640 });
  await image.click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(image).toBeFocused();
  await add.click();
  await field.fill("   ");
  await expect(save).toBeDisabled();
  await field.fill(text);
  await page.route("**/exercises/7/note", (route) => route.abort(), { times: 1 });
  await save.click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await expect(field).toHaveValue(text);
  await save.click();
  await expect(edit).toBeVisible();
  await expect(add).toHaveCount(0);
  await expect(page.getByText(text, { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  const completed = await page.request.put(endpoint + "/" + first.id + "/completion", {
    headers,
    data: { version: first.version },
  });
  expect(completed.ok()).toBe(true);
  const second = await start(true);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.reload();
  await expect(page.getByText(text, { exact: true })).toHaveCount(2);
  await expect(page.getByRole("button", { name: /Добавить заметку.*Бег/ })).toBeVisible();
  await edit.first().click();
  await expect(field).toHaveValue(text);
  await field.fill("Спинка на 5");
  await save.click();
  await expect(page.getByText("Спинка на 5", { exact: true })).toHaveCount(2);
  await page.reload();
  await edit.last().click();
  await expect(field).toHaveValue("Спинка на 5");
  await field.fill("Черновик");
  const remove = dialog.getByRole("button", { name: "Удалить заметку" });
  await remove.click();
  await dialog.getByRole("button", { name: "Отмена" }).click();
  await expect(field).toHaveValue("Черновик");
  await remove.click();
  await dialog.getByRole("button", { name: "Удалить", exact: true }).click();
  await expect(add).toHaveCount(2);
  await page.reload();
  await expect(add).toHaveCount(2);
  delete second.exercises[0].exercise.note;
  delete second.exercises[2].exercise.note;
  expect(await (await page.request.get(endpoint + "/active")).json()).toEqual(second);
});
