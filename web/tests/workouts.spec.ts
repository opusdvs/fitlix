import { expect, test } from "@playwright/test";
import { authenticate, testOptions } from "./auth";

const path = "/app/workouts/new";
const endpoint = "/api/v1/workouts";
test.use({ ...testOptions, timezoneId: "Asia/Kathmandu" });

test("direct entry and catalog selection wait for an explicit start", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await authenticate(page);
  await page.goto(path);
  const start = page.getByRole("button", { name: "Начать тренировку" });
  await expect(start).toBeVisible();
  await page.getByRole("link", { name: "Открыть каталог" }).click();
  await page.getByRole("button", { name: "Добавить в тренировку «Бег»" }).click();
  await expect(start).toBeVisible();
  expect((await page.request.get(endpoint + "/active")).status()).toBe(204);

  const response = page.waitForResponse("**" + endpoint);
  await start.click();
  const created = await response;
  expect(created.status()).toBe(201);
  expect(created.request().postDataJSON()).toEqual({ utcOffsetMinutes: 345 });
  const workout = await created.json();
  expect(workout.startedAt).toMatch(/\+05:45$/);
  await expect(page.getByRole("heading", { name: "Активная тренировка" })).toBeVisible();
  await expect(page.locator("header time")).toHaveAttribute("datetime", workout.startedAt);
  await expect(start).toHaveCount(0);
  await expect(page.getByText("После перезагрузки страницы", { exact: false })).toBeVisible();
  const list = page.getByRole("list", { name: "Упражнения" });
  await expect(list).toContainText("Бег");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.getByRole("link", { name: "Свернуть" }).click();
  await page.getByRole("navigation").getByRole("button", { name: "Начать" }).click();
  await expect(list).toContainText("Бег");
  const reload = await page.reload();
  expect(await reload!.text()).toContain(workout.startedAt);
  await expect(page.locator("header time")).toHaveAttribute("datetime", workout.startedAt);
  await expect(page.getByText("Пока нет упражнений")).toBeVisible();
  expect(await (await page.request.get(endpoint + "/active")).json()).toEqual(workout);
});

test("calendar start blocks repeated clicks and recovers a lost response", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await authenticate(page);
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
