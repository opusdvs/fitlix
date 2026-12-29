import { expect, test, type Page } from "@playwright/test";
import { addExercise } from "./picker";

const active = "/api/v1/workouts/active";
const completion = "**/workouts/*/completion";
const finish = (page: Page) =>
  page.getByRole("button", { name: "Завершить тренировку", exact: true });
const dialog = (page: Page) => page.getByRole("dialog", { name: "Завершить тренировку?" });
const confirm = (page: Page) => dialog(page).getByRole("button", { name: "Завершить тренировку" });
const saved = (page: Page) => page.getByText("Изменения сохранены");
const distance = (page: Page) => page.getByLabel(/Дистанция, км, «Бег»/);

export async function collapseAndResumeBackdatedWorkout(page: Page, date: string) {
  await page.getByRole("link", { name: "Свернуть" }).click();
  const card = page.getByRole("region", { name: "Тренировка идёт" });
  await expect(card).toContainText("Запись задним числом");
  await expect(card.getByRole("time")).toHaveAttribute("datetime", date);
  await expect(card).not.toContainText("включая отдых");
  await card.getByRole("link", { name: "Продолжить тренировку" }).click();
}

async function startRun(page: Page) {
  await page.getByRole("link", { name: "Открыть каталог" }).click();
  await addExercise(page, "Бег");
  await page.getByLabel(/Время, мин, «Бег»/).fill("20");
  const mark = page.getByRole("button", { name: "Отметить бег выполненным" });
  await expect(mark).toBeVisible();
  await expect(finish(page)).toHaveCount(0);
  await mark.click();
  await expect(finish(page)).toHaveAttribute("data-variant", "primary");
  await expect(saved(page)).toBeVisible();
}

export function completionTests() {
  test.use({ timezoneId: "America/Los_Angeles", viewport: { width: 390, height: 844 } });

  test("reviews only marked results, returns to editing and completes a partial workout", async ({
    page,
  }) => {
    await startRun(page);
    await page.getByRole("link", { name: "Добавить упражнение" }).click();
    await addExercise(page, "Жим штанги лёжа");
    const add = page.getByRole("button", { name: /Добавить подход/ });
    await add.click();
    await page.getByLabel(/Повторения, подход 1/).fill("10");
    await page.getByRole("checkbox").check();
    await add.click();
    await expect(page.getByRole("button", { name: "Ввести подход 2" })).toHaveAttribute(
      "data-variant",
      "primary",
    );
    await expect(finish(page)).toHaveAttribute("data-variant", "secondary");
    await finish(page).click();
    await expect(dialog(page).getByRole("listitem")).toHaveText([
      "Бег — 20 мин",
      "Жим штанги лёжа — 1 подход",
    ]);
    await expect(dialog(page)).toContainText(
      "Неотмеченные подходы и кардио не войдут в результаты.",
    );
    for (const width of [320, 390, 1024, 1440]) {
      await page.setViewportSize({ width, height: width === 320 ? 568 : 844 });
      await expect(dialog(page)).toBeInViewport({ ratio: 1 });
      await expect(confirm(page)).toBeInViewport({ ratio: 1 });
      expect((await dialog(page).boundingBox())!.width).toBe(Math.min(358, width - 32));
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
    await page.keyboard.press("Escape");
    await expect(finish(page)).toBeFocused();
    await finish(page).click();
    await dialog(page).getByRole("button", { name: "Продолжить запись" }).click();
    await expect(finish(page)).toBeFocused();
    await expect(page.getByLabel(/Повторения, подход 1/)).toHaveValue("10");
    await page.getByLabel(/Вес, кг, подход 1/).fill("100,25");
    await page.getByRole("link", { name: "Добавить упражнение" }).click();
    await addExercise(page, "Подтягивания");
    await page.getByRole("button", { name: /Добавить подход «Подтягивания»/ }).click();
    await page.getByLabel(/Дополнительный вес, кг, подход 1/).fill("2,5");
    await page.getByLabel(/Повторения, подход 1 «Подтягивания»/).fill("8");
    await page.getByRole("checkbox", { name: /подход 1 «Подтягивания»/ }).check();
    await page.getByLabel("Название тренировки", { exact: true }).fill("Грудь и кардио");
    const { id, date } = await (await page.request.get(active)).json();
    const pending = Promise.withResolvers<void>();
    await page.route(completion, async (route) => {
      await pending.promise;
      await route.continue();
    });
    await finish(page).click();
    await confirm(page).click();
    await page.keyboard.press("Escape");
    await expect(dialog(page).getByRole("button", { name: "Завершаем…" })).toBeDisabled();
    await expect(dialog(page).getByRole("button", { name: "Продолжить запись" })).toBeDisabled();
    pending.resolve();
    await expect(page).toHaveURL(`/app/workouts/${id}/summary`);
    await expect(page.getByRole("heading", { name: "Итоги тренировки" })).toBeVisible();
    await expect(page.getByText("Грудь и кардио", { exact: true })).toBeVisible();
    await expect(page.getByRole("status")).toHaveText("Сохранено");
    const volume = page.getByRole("region", { name: "Тренировочный объём" });
    await expect(volume).toContainText("1 022,5 кг");
    await expect(volume).toContainText("Учтено 2 из 3 подходов");
    await volume.getByRole("button", { name: "Как считали" }).click();
    const calculation = page.getByRole("region", { name: "Расчёт объёма" });
    await expect(calculation).toContainText("100,25 кг × 10");
    await expect(calculation).toContainText("2,5 кг × 8");
    await expect(calculation).toContainText("20 кг");
    await page.setViewportSize({ width: 320, height: 568 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    await volume.getByRole("button", { name: "Скрыть расчёт" }).click();
    await expect(calculation).toBeHidden();
    const bench = page.getByRole("table", { name: "Жим штанги лёжа" });
    await expect(bench.getByRole("row")).toHaveCount(2);
    await expect(bench.getByRole("cell")).toHaveText(["100,25", "10"]);
    const pull = page.getByRole("table", { name: "Подтягивания" });
    await expect(pull).toContainText("Доп. вес, кг");
    await expect(pull.getByRole("cell")).toHaveText(["2,5", "8"]);
    const run = page.getByRole("region", { name: "Бег" });
    await expect(run).toContainText("20 минут");
    await expect(run).not.toContainText("Дистанция");
    await expect(
      page.getByText("При следующем выполнении вы увидите прошлые результаты."),
    ).toBeVisible();
    const open = page.getByRole("link", { name: "Открыть календарь" });
    for (const width of [1440, 1024, 320, 390]) {
      await page.setViewportSize({ width, height: width === 320 ? 568 : 844 });
      await expect(open).toBeVisible();
      await expect(page.getByRole("link", { name: "На главную" })).toHaveCount(
        width >= 1024 ? 1 : 0,
      );
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
    // The shared recording may have started on a different day in Asia/Kathmandu.
    await page.clock.setFixedTime(new Date(date + "T12:00:00"));
    await open.click();
    await expect(page).toHaveURL("/app/calendar");
    await expect(page.getByRole("heading", { name: "Календарь" })).toBeVisible();
    expect((await page.request.get(active)).status()).toBe(204);
    const record = page.getByRole("link", { name: /Грудь и кардио/ });
    await expect(record).toContainText("3 упражнения · 2 подхода");
    await record.click();
    await expect(page).toHaveURL(`/app/workouts/${id}`);
    await expect(page.getByRole("heading", { name: "Грудь и кардио" })).toBeVisible();
    await expect(page.getByText("Завершена", { exact: true })).toBeVisible();
    await expect(page.getByText("Сохранено")).toHaveCount(0);
    await expect(bench.getByRole("cell")).toHaveText(["100,25", "10"]);
    await expect(volume).toContainText("1 022,5 кг");
    // Leave the shared account without pull-up history for the first-entry tests.
    await page.getByRole("button", { name: "Удалить", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Удалить тренировку" }).click();
    await expect(page).toHaveURL("/app/calendar");
  });

  test("waits for the last date and distance, then retries a lost completion response once", async ({
    page,
    context,
  }) => {
    await startRun(page);
    const initial = await (await page.request.get(active)).json();
    const other = await context.newPage();
    await other.setViewportSize({ width: 1440, height: 900 });
    await other.goto("/app/workouts/new");
    await expect(finish(other)).toBeEnabled();
    const current = other.getByRole("navigation").locator('[aria-current="page"]');
    await expect(current).toHaveText("Идёт тренировка");
    const details = Promise.withResolvers<void>();
    const exercises = Promise.withResolvers<void>();
    const versions: number[] = [];
    await page.route("**/workouts/*/details", async (route) => {
      await details.promise;
      await route.continue();
    });
    await page.route("**/workouts/*/exercises", async (route) => {
      await exercises.promise;
      await route.continue();
    });
    await page.route(completion, async (route) => {
      versions.push(route.request().postDataJSON().version);
      if (versions.length === 1) {
        const response = await route.fetch();
        expect(response.status()).toBe(200);
        await route.abort();
      } else await route.continue();
    });
    await page.getByRole("button", { name: "Название, дата и заметки" }).click();
    const date = page.getByLabel("Дата", { exact: true });
    await date.fill("2999-01-01");
    await expect(finish(page)).toBeDisabled();
    const first = page.waitForRequest("**/workouts/*/details");
    await date.fill("2024-02-29");
    await date.blur();
    await first;
    await distance(page).fill("3,2");
    await finish(page).click();
    await expect(dialog(page)).toContainText("29 февраля 2024");
    await expect(dialog(page)).toContainText("Бег — 20 мин, 3,2 км");
    await expect(dialog(page)).not.toContainText("Неотмеченные");
    await confirm(page).click();
    await expect(dialog(page).getByText("Сохраняем изменения…")).toBeDisabled();
    expect(versions).toEqual([]);
    const last = page.waitForRequest("**/workouts/*/exercises");
    details.resolve();
    expect((await last).postDataJSON().exercises[0].cardio.distanceMeters).toBe(3200);
    expect(versions).toEqual([]);
    exercises.resolve();
    await expect(dialog(page).getByRole("alert")).toContainText(
      "Не удалось подтвердить завершение",
    );
    expect(versions).toEqual([initial.version + 2]);
    await dialog(page).getByRole("button", { name: "Повторить" }).click();
    await expect(page).toHaveURL(`/app/workouts/${initial.id}/summary`);
    await expect(page.getByRole("region", { name: "Тренировочный объём" })).toContainText(
      "Только кардио",
    );
    expect(versions).toEqual([initial.version + 2, initial.version + 2]);
    const summaryDate = page.getByRole("time");
    const recordedDistance = page
      .getByRole("region", { name: "Бег" })
      .getByText("3,2 км", { exact: true });
    await expect(summaryDate).toHaveAttribute("datetime", "2024-02-29");
    await expect(summaryDate).toHaveText("29 февраля");
    await expect(recordedDistance).toBeVisible();
    await expect(finish(other)).toHaveCount(0);
    await expect(current).toHaveText("Новая тренировка");
    expect(
      await page.evaluate(() =>
        Object.keys(localStorage).filter((key) => key.startsWith("fitlix.workout.")),
      ),
    ).toEqual([]);
    expect((await page.request.get(active)).status()).toBe(204);
    await page.reload();
    await expect(summaryDate).toHaveAttribute("datetime", "2024-02-29");
    await expect(summaryDate).toHaveText("29 февраля");
    await expect(recordedDistance).toBeVisible();
    await expect(page.getByRole("status")).toHaveText("Сохранено");
    expect(versions).toEqual([initial.version + 2, initial.version + 2]);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole("link", { name: "На главную" }).click();
    await expect(page).toHaveURL("/app");
    await expect(page.getByRole("link", { name: "Подробнее о тренировке" })).toBeVisible();
    await page.getByRole("navigation").getByRole("button", { name: "Начать тренировку" }).click();
    await expect(page.getByText("Пока нет упражнений")).toBeVisible();
    expect((await (await page.request.get(active)).json()).id).not.toBe(initial.id);
  });

  test("requires a fresh confirmation after a failed save or a concurrent edit", async ({
    page,
    context,
  }) => {
    await startRun(page);
    const versions: number[] = [];
    page.on("request", (request) => {
      if (request.url().endsWith("/completion")) versions.push(request.postDataJSON().version);
    });
    await distance(page).fill("3,");
    await distance(page).blur();
    await expect(finish(page)).toBeDisabled();
    const pause = Promise.withResolvers<void>();
    await page.route(
      "**/workouts/*/exercises",
      async (route) => {
        await pause.promise;
        await route.abort();
      },
      { times: 1 },
    );
    await distance(page).fill("3,5");
    await finish(page).click();
    await confirm(page).click();
    pause.resolve();
    await expect(dialog(page)).toHaveCount(0);
    await expect(distance(page)).toHaveValue("3,5");
    await page.getByRole("button", { name: "Повторить", exact: true }).click();
    await expect(saved(page)).toBeVisible();
    expect(versions).toEqual([]);

    const other = await context.newPage();
    await other.goto("/app/workouts/new");
    await finish(page).click();
    await distance(other).fill("4,");
    await distance(other).blur();
    await confirm(page).click();
    await expect(dialog(page).getByRole("alert")).toContainText("другой вкладке");
    expect(versions).toEqual([]);
    await distance(other).fill("4");
    await distance(other).blur();
    await expect(saved(other)).toBeVisible();
    await dialog(page).getByRole("button", { name: "Повторить" }).click();
    await expect(dialog(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Сверить изменения" }).click();
    await expect(page.getByRole("dialog")).toContainText("3,5 км");
    await expect(page.getByRole("dialog")).toContainText("4 км");
    await page.getByRole("button", { name: "Загрузить из аккаунта" }).click();
    await expect(distance(page)).toHaveValue("4");
    expect(versions).toHaveLength(1);
    await finish(page).click();
    await expect(dialog(page)).toContainText("4 км");
    await confirm(page).click();
    await expect(page).toHaveURL(/\/app\/workouts\/\d+\/summary$/);
    await expect(page.getByText("4 км")).toBeVisible();
    expect(versions).toEqual([versions[0], versions[0] + 1]);
  });
}
