import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { testOptions } from "./auth";

export async function createPlan(page: Page, date: string, name: string, { empty = false } = {}) {
  const { csrfToken } = await (await page.request.get("/api/v1/auth/session")).json();
  const headers = { Origin: new URL(testOptions.baseURL!).origin, "X-CSRF-Token": csrfToken };
  const response = await page.request.post("/api/v1/workouts/plans", {
    headers,
    data: {
      date,
      name,
      notes: "Спокойный темп",
      requestId: randomUUID(),
      utcOffsetMinutes: -720,
      exercises: empty
        ? []
        : [
            {
              id: randomUUID(),
              exerciseId: "18",
              sets: [12, 10, 8].map((reps, i) => ({
                id: randomUUID(),
                reps,
                weightGrams: 60000 + i * 10000,
              })),
            },
            {
              id: randomUUID(),
              exerciseId: "33",
              cardio: { durationMinutes: 20, distanceMeters: 3000 },
            },
          ],
    },
  });
  expect(response.status()).toBe(201);
  const { id } = await response.json();
  const path = "/api/v1/workouts/" + id + "/plan";
  return { path, headers };
}

export function planStartTests() {
  // UTC+14 is always ahead of the plan creator's UTC-12 date, even with a real server clock.
  test.use({ timezoneId: "Pacific/Kiritimati" });
  test("calendar distinguishes an unnamed workout from tomorrow's plan", async ({ page }) => {
    const now = Date.now() + 14 * 3600_000;
    const date = new Date(now).toISOString().slice(0, 10);
    const tomorrow = new Date(now + 86_400_000).toISOString().slice(0, 10);
    const { path, headers } = await createPlan(page, date, "");
    const started = await page.request.post(path + "/start", {
      headers,
      data: { version: 1, utcOffsetMinutes: 840 },
    });
    expect(started.status()).toBe(201);
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto("/app/calendar");
    const card = page.getByRole("region", { name: "Активная тренировка" });
    const title = "Жим штанги лёжа, бег";
    await expect(card.getByRole("heading")).toHaveText(title);
    await expect(page.getByRole("link", { name: "Запланировать", exact: true })).toBeVisible();
    await expect(page.getByText("Нет тренировок", { exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { pressed: true })).toHaveAccessibleName(
      /активная тренировка/,
    );
    const future = await createPlan(page, tomorrow, "Спина и плечи");
    await page.goto("/app/calendar?date=" + tomorrow);
    await expect(page.getByRole("heading", { name: /Спина и плечи/ })).toBeVisible();
    await expect(page.getByRole("link", { name: "Продолжить" })).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    await page.getByRole("button", { name: "Открыть план" }).click();
    const dialog = page.getByRole("dialog", { name: "Спина и плечи" });
    await expect(dialog.getByRole("link", { name: /Изменить план/ })).toBeVisible();
    await expect(dialog.getByRole("link", { name: "Запланировать ещё" })).toBeVisible();
    await expect(dialog.getByRole("button", { name: /Копировать/ })).toBeVisible();
    await dialog.getByRole("button", { name: "Закрыть" }).click();
    await card.getByRole("link", { name: "Продолжить" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    await page.getByRole("button", { name: "Отменить тренировку" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Отменить тренировку" }).click();
    await expect(page).toHaveURL("/app/calendar");
    expect((await page.request.delete(path + "?version=2", { headers })).status()).toBe(204);
    expect((await page.request.delete(future.path + "?version=1", { headers })).status()).toBe(204);
  });

  for (const width of [390, 1280]) {
    test(`start a plan on its date, recover a lost response and cancel at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 844 });
      const date = new Date(Date.now() + 14 * 3600_000).toISOString().slice(0, 10);
      const name = "Грудь и кардио";
      const { path, headers } = await createPlan(page, date, name);
      const second = await createPlan(page, date, "Вечер");
      const original = await (await page.request.get(second.path)).json();
      await page.goto("/app/calendar");
      const main = page.getByRole("main");
      const card = main.getByRole("listitem").filter({ hasText: name });
      const start = card.getByRole("button", { name: "Начать по плану" });
      const attempts: number[] = [];
      await page.route("**" + path + "/start", async (route) => {
        expect(route.request().postDataJSON()).toEqual({ version: 1, utcOffsetMinutes: 840 });
        const response = await route.fetch();
        attempts.push(response.status());
        if (attempts.length === 1) await route.abort();
        else await route.fulfill({ response });
      });
      await start.dblclick();
      const error = main.getByRole("alert");
      await expect(error).toContainText(name);
      await error.getByRole("button", { name: "Повторить" }).click();
      await expect(page).toHaveURL("/app/workouts/new");
      expect(attempts).toEqual([201, 200]);
      await expect(main.getByText("По плану", { exact: true })).toBeVisible();
      await expect(main.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "0");
      const list = main.getByRole("list", { name: "Упражнения" });
      await expect(list.locator("strong")).toHaveText(["Жим штанги лёжа", "Бег"]);
      await expect(list.getByText("План", { exact: true })).toBeVisible();
      await expect(list.getByText(/ × /)).toHaveText(["60 × 12", "70 × 10", "80 × 8"]);
      await expect(list.getByText("План · 20 мин · 3 км")).toBeVisible();
      const weight = list.getByLabel(/^Вес, кг, подход 1/);
      const reps = list.getByLabel(/^Повторения, подход 1/);
      const time = list.getByLabel(/^Время, мин/);
      await expect(weight).toHaveAccessibleDescription("План 60 × 12");
      await expect(time).toHaveAccessibleDescription("План · 20 мин · 3 км");
      const fields = list.getByRole("textbox");
      await expect(fields).toHaveCount(8);
      for (const field of await fields.all()) await expect(field).toHaveValue("");
      await expect(list.getByRole("checkbox", { checked: true })).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      await weight.fill("57,5");
      await reps.fill("11");
      await time.fill("22");
      await expect(main.getByText("Изменения сохранены")).toBeVisible();
      await page.reload();
      await expect(main.getByRole("heading", { name })).toBeVisible();
      await expect(weight).toHaveValue("57,5");
      await expect(reps).toHaveValue("11");
      await expect(time).toHaveValue("22");
      await expect(reps).toHaveAccessibleDescription("План 60 × 12");
      await expect(time).toHaveAccessibleDescription("План · 20 мин · 3 км");
      const recording = await (await page.request.get("/api/v1/workouts/active")).json();
      await page.goto("/app/calendar");
      await expect(main.getByText("1 план", { exact: true })).toBeVisible();
      const current = main.getByRole("region", { name: "Активная тренировка" });
      await expect(current.getByRole("heading", { name })).toBeVisible();
      await expect(current).toContainText("0 из 3 подходов");
      await expect(current).toContainText(recording.startedAt.slice(11, 16));
      await expect(page.getByRole("link", { name: "Продолжить" })).toHaveCount(1);
      await expect(main.getByRole("button", { name: "Начать по плану" })).toHaveCount(0);
      await expect(main.getByText("Вечер")).toBeVisible();
      await main.getByRole("button", { name: "Следующий месяц" }).click();
      const month = await main.locator("#calendar-month").innerText();
      await expect(current.getByRole("heading", { name })).toBeVisible();
      await current.getByRole("link", { name: "Продолжить" }).click();
      await expect(page).toHaveURL("/app/workouts/new");
      await expect(main.getByRole("heading", { name })).toBeVisible();
      await expect(reps).toHaveValue("11");
      await main.getByRole("link", { name: "Свернуть" }).click();
      await expect(main.locator("#calendar-month")).toHaveText(month);
      await main.getByRole("button", { name: "Сегодня" }).click();
      await current.getByRole("link", { name: "Продолжить" }).click();
      await expect(reps).toHaveValue("11");
      expect(await (await page.request.get(second.path)).json()).toEqual(original);
      expect(await (await page.request.get("/api/v1/workouts/active")).json()).toEqual(recording);
      const cancel = main.getByRole("button", { name: "Отменить тренировку" });
      await expect(cancel).toBeInViewport({ ratio: 1 });
      await expect(cancel).toHaveCSS("height", "44px");
      await cancel.click();
      const dialog = page.getByRole("dialog", { name: "Отменить тренировку?" });
      await expect(dialog).toBeInViewport({ ratio: 1 });
      await expect(dialog).toHaveCSS("width", "358px");
      await dialog.getByRole("button", { name: "Продолжить запись" }).click();
      await expect(cancel).toBeFocused();
      await expect(reps).toHaveValue("11");
      await expect(page.getByLabel("Дата", { exact: true })).toHaveValue(date);
      await cancel.click();
      await dialog.getByRole("button", { name: "Отменить тренировку" }).click();
      await expect(page).toHaveURL("/app/calendar");
      await expect(start).toBeVisible();
      await expect(main.locator("time")).toHaveAttribute("datetime", date);
      await expect(main.getByText("2 плана", { exact: true })).toBeVisible();
      expect((await page.request.delete(path + "?version=2", { headers })).status()).toBe(204);
      expect((await page.request.delete(second.path + "?version=1", { headers })).status()).toBe(
        204,
      );
    });

    test(`cancel a missed plan, restart and keep only actual results at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 844 });
      const source = new Date(Date.now() + 14 * 3600_000);
      const date = source.toISOString().slice(0, 10);
      const name = "Грудь и кардио";
      const { path, headers } = await createPlan(page, date, name);
      const original = await (await page.request.get(path)).json();
      // The browser is now in the next month. Reloading the editor loses calendar selection.
      const nextMonth = Date.UTC(source.getUTCFullYear(), source.getUTCMonth() + 1, 1);
      await page.clock.setFixedTime(new Date(nextMonth));
      await page.goto("/app/calendar");
      const main = page.getByRole("main");
      await main.getByRole("button", { name: "Предыдущий месяц" }).click();
      await main.getByRole("button", { name: /1 план/ }).click();
      const start = main.getByRole("button", { name: "Начать сегодня" });
      await start.click();
      const list = main.getByRole("list", { name: "Упражнения" });
      const reps = list.getByLabel(/^Повторения, подход 1/);
      const time = list.getByLabel(/^Время, мин/);
      await reps.fill("11");
      await list.getByRole("checkbox").first().check();
      await time.fill("25");
      const toggle = main.getByRole("button", { name: "Название, дата и заметки" });
      if (width === 390) await toggle.click();
      const day = main.getByLabel("Дата", { exact: true });
      await day.fill("2023-12-31");
      await main.getByLabel("Название тренировки", { exact: true }).fill("Другое название");
      await expect(main.getByText("Изменения сохранены")).toBeVisible();
      await page.reload();
      await expect(main.getByRole("heading", { name: "Другое название" })).toBeVisible();
      await expect(day).toHaveValue("2023-12-31");
      const cancel = main.getByRole("button", { name: "Отменить тренировку" });
      await cancel.click();
      const dialog = page.getByRole("dialog");
      const label = source.toLocaleDateString("ru-RU", {
        day: "numeric",
        month: "long",
        timeZone: "UTC",
      });
      await expect(dialog).toHaveAccessibleDescription(
        `Введённые результаты будут удалены. План «${name}» вернётся в календарь на ${label}.`,
      );
      await page.keyboard.press("Escape");
      await expect(time).toHaveValue("25");
      await cancel.click();
      await dialog.getByRole("button", { name: "Отменить тренировку" }).click();
      await expect(page).toHaveURL("/app/calendar");
      await expect(main.locator("time")).toHaveAttribute("datetime", date);
      await expect(main.getByRole("button", { pressed: true })).toHaveAccessibleName(/1 план/);
      expect(await (await page.request.get(path)).json()).toEqual({ ...original, version: 2 });
      await start.click();
      await expect(main.getByRole("heading", { name })).toBeVisible();
      await expect(list.getByText(/ × /)).toHaveText(["60 × 12", "70 × 10", "80 × 8"]);
      await expect(time).toHaveAccessibleDescription("План · 20 мин · 3 км");
      await expect(list.getByRole("checkbox", { checked: true })).toHaveCount(0);
      for (const field of await list.getByRole("textbox").all())
        await expect(field).toHaveValue("");
      // Check the completed record in a separate month on this shared account.
      const actual = width === 390 ? "2023-04-15" : "2023-05-15";
      if (width === 390) await toggle.click();
      await day.fill(actual);
      if (width === 390) await toggle.click();
      await list.getByLabel(/^Вес, кг, подход 1/).fill("55");
      await reps.fill("9");
      await list.getByRole("checkbox").first().check();
      await time.fill("23");
      await main.getByRole("button", { name: "Отметить бег выполненным" }).click();
      await main.getByRole("button", { name: "Завершить тренировку" }).click();
      await dialog.getByRole("button", { name: "Завершить тренировку" }).click();
      await expect(main.getByRole("heading", { name: "Итоги тренировки" })).toBeVisible();
      const summary = new URL(page.url()).pathname.replace("/app/", "/api/v1/");
      await expect(main.locator("time")).toHaveAttribute("datetime", actual);
      await expect(main.getByRole("cell")).toHaveText(["55", "9"]);
      await expect(main.getByRole("region", { name: "Бег" })).toContainText("23 минуты");
      expect((await page.request.get(path)).status()).toBe(404);
      await page.clock.setFixedTime(new Date(actual));
      await main.getByRole("link", { name: "Открыть календарь" }).click();
      await expect(main.getByText("1 занятие", { exact: true })).toBeVisible();
      await expect(main.getByRole("listitem")).toHaveCount(1);
      await expect(main.getByRole("link", { name: /Грудь и кардио/ })).toContainText(
        "2 упражнения · 1 подход",
      );
      // The next viewport starts a plan without prior results.
      const { version } = await (await page.request.get(summary)).json();
      expect(
        (await page.request.delete(summary + "?version=" + version, { headers })).status(),
      ).toBe(204);
    });

    test(`missed plan offers today or moving with goals across months at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 844 });
      const year = width === 390 ? 2082 : 2084;
      const name = "Грудь и кардио";
      const { path } = await createPlan(page, year + "-12-21", name);
      await page.clock.setFixedTime(new Date(year + "-12-22T00:00:00Z"));
      await page.goto("/app/calendar");
      const main = page.getByRole("main");
      const source = main.getByRole("button", { name: /21 декабря .*1 план/ });
      await source.click();
      await expect(main.getByText("Пропущено")).toBeVisible();
      await expect(main.getByText("Жим штанги лёжа · 3 подхода")).toBeVisible();
      await expect(main.getByText("Бег · 20 мин")).toBeVisible();
      await main.getByRole("button", { name: /Грудь и кардио/ }).click();
      const dialog = page.getByRole("dialog");
      await expect(dialog.getByRole("link", { name: /Изменить план/ })).toBeVisible();
      await page.keyboard.press("Escape");
      const move = main.getByRole("button", { name: "Перенести", exact: true });
      await move.click();
      await expect(dialog.getByLabel("Новая дата")).toHaveValue(year + "-12-23");
      await dialog.getByRole("button", { name: "Оставить 21 декабря" }).click();
      await expect(move).toBeFocused();
      await page.route("**" + path + "/start", async (route) => {
        expect(route.request().postDataJSON()).toEqual({ version: 1, utcOffsetMinutes: 840 });
        await route.fulfill({ status: 409, json: { code: "workout_active" } });
      });
      await main.getByRole("button", { name: "Начать сегодня" }).click();
      await expect(main.getByRole("alert")).toContainText("Выбранный план сохранён");
      await expect(main.getByRole("link", { name: "Продолжить тренировку" })).toHaveAttribute(
        "href",
        "/app/workouts/new",
      );
      await main.getByRole("button", { name: /22 декабря .*нет тренировок/ }).click();
      await expect(main.getByRole("alert")).toHaveCount(0);
      await source.click();
      await move.click();
      const input = dialog.getByLabel("Новая дата");
      await input.fill(year + "-12-22");
      await expect(dialog.getByRole("button", { name: /Перенести на/ })).toBeDisabled();
      await input.fill(year + 1 + "-01-01");
      // Lose both the successful response and the immediate check of the new date.
      let committed = false;
      await page.route(
        "**" + path,
        async (route) => {
          if (route.request().method() === "PUT") {
            expect((await route.fetch()).status()).toBe(200);
            committed = true;
            await route.abort();
          } else if (committed) await route.abort();
          else await route.continue();
        },
        { times: 3 },
      );
      await dialog.getByRole("button", { name: "Перенести на 1 января" }).click();
      await dialog.getByRole("button", { name: "Повторить" }).click();
      await expect(main.getByText("План перенесён с 21 декабря.")).toBeVisible();
      await expect(main.getByRole("alert")).toHaveCount(0);
      await expect(main.getByRole("button", { name: /^Начать/ })).toHaveCount(0);
      await main.getByRole("button", { name: /Грудь и кардио/ }).click();
      await expect(dialog).toContainText("3 км");
      await expect(dialog).toContainText("60");
      await page.keyboard.press("Escape");
      await main.getByRole("button", { name: "Предыдущий месяц" }).click();
      await expect(main.getByRole("button", { name: /21 декабря .*нет тренировок/ })).toBeVisible();
    });
  }
}
