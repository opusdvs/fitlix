import { rm } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { authenticate, newAddress, readCode, testOptions } from "./auth";

test.use(testOptions);

for (const width of [320, 390, 1440]) {
  test(`email login at ${width}px`, async ({ page, context }) => {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 844 });
    await page.goto("/");
    await page.getByRole("link", { name: "Войти или зарегистрироваться" }).click();
    await expect(page).toHaveURL("/login");
    const email = newAddress();
    const field = page.getByLabel("Электронная почта");
    const send = page.getByRole("button", { name: "Получить код" });
    await expect(send).toBeDisabled();
    await field.fill(email);
    await send.click();
    const input = page.getByLabel("Одноразовый код");
    await expect(input).toBeFocused();
    await expect(page.getByRole("button", { name: /Отправить ещё раз через/ })).toBeDisabled();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    const code = await readCode(email);
    await input.fill(code === "000000" ? "000001" : "000000");
    await input.press("Enter");
    await expect(page.getByRole("main").getByRole("alert")).toContainText("Неверный код");
    await expect(input).toBeFocused();
    await input.pressSequentially(code);
    const beforeLogin = Math.floor(Date.now() / 1000);
    await page.getByRole("button", { name: "Войти" }).click();
    await expect(page).toHaveURL("/app");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Мой дневник");
    const [session] = await context.cookies();
    expect(session).toMatchObject({
      name: "__Host-fitlix_session",
      httpOnly: true,
      secure: true,
      sameSite: "Lax",
      domain: new URL(testOptions.baseURL!).hostname,
      path: "/",
    });
    const lifetime = 30 * 24 * 60 * 60;
    expect(session.expires).toBeGreaterThanOrEqual(beforeLogin + lifetime);
    expect(session.expires).toBeLessThanOrEqual(Math.ceil(Date.now() / 1000) + lifetime);
    expect(await page.evaluate(() => document.cookie)).not.toContain("fitlix_session");
    expect(await context.cookies("https://staging.fitlix.ru/")).toHaveLength(0);
    const response = await page.reload();
    expect(response?.headers()["cache-control"]).toContain("no-store");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Мой дневник");
    await page.goto("/login");
    await expect(page).toHaveURL("/app");
    // Unload the diary so only the calendar request can trigger the redirect.
    await page.goto("about:blank");
    await context.clearCookies();
    await page.goto("/app/calendar");
    await expect(page).toHaveURL("/login");
  });
}

test("the site redirects straight to the diary after restarting Chromium", async ({
  playwright,
}, testInfo) => {
  const profile = testInfo.outputPath("profile");
  const launch = () => playwright.chromium.launchPersistentContext(profile, testOptions);
  let context = await launch();
  try {
    await authenticate(await context.newPage());
    await context.close();

    context = await launch();
    const page = await context.newPage();
    const root = page.waitForResponse("/");
    await page.goto("/");
    const response = await root;
    expect(response.status()).toBe(307);
    expect(response.headers().location).toBe("/app");
    expect(response.headers()["cache-control"]).toContain("no-store");
    await expect(page).toHaveURL("/app");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Мой дневник");
  } finally {
    await context.close();
    await rm(profile, { recursive: true, force: true });
  }
});

test("change email, cooldown and retry after network failure", async ({ page }) => {
  await page.goto("/login");
  const field = page.getByLabel("Электронная почта");
  const email = newAddress();
  await field.click();
  await field.fill(email);
  await page.route("**/api/v1/auth/codes", (route) => route.abort(), { times: 1 });
  await page.getByRole("button", { name: "Получить код" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Не удалось отправить код");
  await page.getByRole("button", { name: "Повторить отправку" }).click();
  await page.getByRole("button", { name: "Изменить почту" }).click();
  await expect(field).toHaveValue(email);
  await field.fill(email.toUpperCase());
  await expect(page.getByRole("button", { name: /Отправить ещё раз через/ })).toBeDisabled();
  const replacement = newAddress();
  await field.fill(replacement);
  await page.getByRole("button", { name: "Получить код" }).click();
  await expect(page.getByText(`Введите код из письма для ${replacement}.`)).toBeVisible();
});

test("the server cooldown survives a reload and allows login with the existing code", async ({
  page,
}) => {
  const email = newAddress();
  await page.goto("/login");
  const field = page.getByLabel("Электронная почта");
  const send = page.getByRole("button", { name: "Получить код" });
  await field.click();
  await field.fill(email);
  await send.click();
  await expect(page.getByLabel("Одноразовый код")).toBeVisible();
  const code = await readCode(email);
  await page.reload();
  await field.click();
  await field.fill(email);
  await send.click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Слишком много запросов");
  await page.getByRole("button", { name: "Ввести полученный код" }).click();
  await expect(page.getByRole("button", { name: /Отправить ещё раз через/ })).toBeDisabled();
  await page.getByLabel("Одноразовый код").fill(code);
  await page.getByRole("button", { name: "Войти" }).click();
  await expect(page).toHaveURL("/app");
});

async function requestTimedCode(page: Page, email: string) {
  await page.clock.install({ time: new Date("2026-01-01T10:00:00Z") });
  await page.goto("/login");
  await page.clock.pauseAt(new Date("2026-01-01T10:05:00Z"));
  await page.getByLabel("Электронная почта").fill(email);
  await page.getByRole("button", { name: "Получить код" }).click();
  await expect(page.getByRole("button", { name: "Отправить ещё раз через 1:00" })).toBeDisabled();
}

test("resend once after the deadline, clear the old code and restart the timer", async ({
  page,
}) => {
  const email = newAddress();
  const requests: unknown[] = [];
  const delivery = Promise.withResolvers<void>();
  await page.route("**/api/v1/auth/codes", async (route) => {
    requests.push(route.request().postDataJSON());
    if (requests.length > 1) await delivery.promise;
    await route.fulfill({ status: 204 });
  });
  await requestTimedCode(page, email);
  const input = page.getByLabel("Одноразовый код");
  await input.fill("012345");
  await page.clock.fastForward(59_000);
  await expect(page.getByRole("button", { name: "Отправить ещё раз через 0:01" })).toBeDisabled();
  await page.clock.fastForward(1000);
  await page.getByRole("button", { name: "Отправить код ещё раз" }).dblclick();
  await expect(page.getByRole("button", { name: "Отправляем…" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Войти" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Изменить почту" })).toBeDisabled();
  delivery.resolve();
  await expect(page.getByRole("status")).toContainText("Новый код отправлен");
  await expect(input).toHaveValue("");
  await expect(input).toBeFocused();
  await expect(page.getByRole("button", { name: "Отправить ещё раз через 1:00" })).toBeDisabled();
  expect(requests).toEqual([{ email }, { email }]);
});

test("failed resends preserve the code and respect the server retry interval", async ({ page }) => {
  const email = newAddress();
  await requestTimedCode(page, email);
  const input = page.getByLabel("Одноразовый код");
  const code = await readCode(email);
  await input.fill(code);
  await page.clock.fastForward(60_000);
  const resend = page.getByRole("button", { name: "Отправить код ещё раз" });
  const alert = page.getByRole("main").getByRole("alert");
  const path = "**/api/v1/auth/codes";
  await page.route(path, (route) => route.abort(), { times: 1 });
  await resend.click();
  await expect(alert).toContainText("Не удалось отправить код");
  await expect(input).toHaveValue(code);
  await page.route(path, (route) => route.fulfill({ status: 503 }), { times: 1 });
  await resend.click();
  await expect(alert).toContainText("Не удалось отправить код");
  await expect(input).toHaveValue(code);
  await page.route(path, (route) =>
    route.fulfill({ status: 429, headers: { "Retry-After": "1837" } }),
  );
  await resend.click();
  await expect(alert).toContainText("Слишком много запросов");
  await expect(page.getByRole("button", { name: "Отправить ещё раз через 30:37" })).toBeDisabled();
  await page.clock.fastForward(60_000);
  await expect(page.getByRole("button", { name: "Отправить ещё раз через 29:37" })).toBeDisabled();
  await expect(input).toHaveValue(code);
  await page.getByRole("button", { name: "Войти" }).click();
  await expect(page).toHaveURL("/app");
});

test("an unknown session keeps the site public and the diary protected", async ({
  page,
  context,
}) => {
  await context.addCookies([
    {
      name: "__Host-fitlix_session",
      value: "BADTOKEN",
      url: testOptions.baseURL!,
      secure: true,
      httpOnly: true,
    },
  ]);
  await page.goto("/");
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("link", { name: "Войти или зарегистрироваться" })).toBeVisible();

  for (const path of [
    "/app",
    "/app/calendar",
    "/app/profile",
    "/app/workouts/new",
    "/app/workouts/plans/new?date=2090-10-12",
    "/app/workouts/plans/1/edit",
    "/app/workouts/1",
    "/app/workouts/1/edit",
    "/app/workouts/1/summary",
    "/app/exercises",
    "/app/exercises/1/history",
  ]) {
    await page.goto(path);
    await expect(page).toHaveURL("/login");
  }
});

test("paste a complete code with leading zeros and correct a single digit", async ({ page }) => {
  await page.goto("/login");
  await page.route("**/api/v1/auth/codes", (route) => route.fulfill({ status: 204 }));
  const email = page.getByLabel("Электронная почта");
  await email.fill("001 234");
  await email.press("ControlOrMeta+a");
  await email.press("ControlOrMeta+c");
  await email.fill("paste@example.com");
  await page.getByRole("button", { name: "Получить код" }).click();
  const field = page.getByLabel("Одноразовый код");
  await expect(field).toBeFocused();
  await field.press("ControlOrMeta+v");
  await expect(field).toHaveValue("001234");
  await field.click({ position: { x: 10, y: 15 } });
  await field.press("5");
  await expect(field).toHaveValue("501234");
});
