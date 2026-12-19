import { expect, test, type Page } from "@playwright/test";
import type { operations } from "../src/shared/api/schema";
import { newAddress, readCode, testAccount, testOptions } from "./auth";

test.use(testOptions);

const sessionPath = "/api/v1/auth/session";
const profile = "/app/profile";
type Account = Awaited<ReturnType<typeof testAccount>>;
type Session = operations["getSession"]["responses"][200]["content"]["application/json"];
let first: Account;
let second: Account;

test.beforeAll(async ({ browser }) => {
  first = await testAccount(browser);
  second = await testAccount(browser);
});

async function openProfile(page: Page) {
  await page.context().addCookies(first.cookies);
  await page.goto(profile);
  await expect(page.locator("dd")).toHaveText(first.email);
  await page.getByLabel("Имя").fill("Черновик");
}

async function expectSecond(page: Page) {
  await expect(page.locator("dd")).toHaveText(second.email);
  await expect(page.getByRole("link", { name: "Профиль" })).toContainText(second.email);
  await expect(page.getByLabel("Имя")).toHaveValue("");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await page.content()).not.toContain(first.email);
}

test("parallel API and SSR requests never share profiles or CSRF tokens", async ({
  browser,
  page,
}) => {
  const other = await browser.newPage(testOptions);
  try {
    await page.context().addCookies(first.cookies);
    await other.context().addCookies(second.cookies);
    async function session(tab: Page): Promise<Session> {
      const response = await tab.request.get(sessionPath);
      expect(response.headers()["cache-control"]).toContain("no-store");
      expect(response.status()).toBe(200);
      return response.json();
    }
    const [a, b] = await Promise.all([session(page), session(other)]);
    expect(a.email).toBe(first.email);
    expect(b.email).toBe(second.email);
    expect(a.userId).not.toBe(b.userId);
    expect(a.csrfToken).not.toBe(b.csrfToken);

    async function checkPage(tab: Page, path: string, own: Session, foreign: Session) {
      const response = await tab.goto(path);
      expect(response?.headers()["cache-control"]).toContain("no-store");
      const html = await response!.text();
      expect(html).toContain(own.email);
      expect(html).not.toContain(foreign.email);
      expect(html).not.toContain(foreign.csrfToken);
      await expect(tab.getByRole("link", { name: "Профиль" })).toContainText(own.email);
    }
    for (const path of [profile, "/app", "/app/calendar", "/app/exercises", "/app/workouts/new"]) {
      await Promise.all([checkPage(page, path, a, b), checkPage(other, path, b, a)]);
    }
  } finally {
    await other.close();
  }
});

test("signing in from an earlier login tab hides the old dialog and replaces the diary", async ({
  page,
  context,
}) => {
  const login = await context.newPage();
  await login.goto("/login");
  const email = newAddress();
  await login.getByLabel("Электронная почта").fill(email);
  await login.getByRole("button", { name: "Получить код" }).click();
  await expect(login.getByLabel("Одноразовый код")).toBeVisible();
  await openProfile(page);
  await page.getByRole("button", { name: "Удалить аккаунт" }).click();
  await expect(page.getByRole("dialog")).toContainText(first.email);
  // Check the outgoing document before the new profile can replace it.
  await page.evaluate(() => {
    window.addEventListener("beforeunload", () => {
      const nodes = document.querySelectorAll("dialog, dd, nav");
      const hidden = Array.from(nodes).every((node) => !node.getClientRects().length);
      sessionStorage.setItem("test.hiddenBeforeReload", String(hidden));
    });
  });
  await login.getByLabel("Одноразовый код").fill(await readCode(email));
  await login.getByRole("button", { name: "Войти" }).click();
  await expect(login).toHaveURL("/app");
  await expect(page.locator("dd")).toHaveText(email);
  expect(await page.evaluate(() => sessionStorage.getItem("test.hiddenBeforeReload"))).toBe("true");
  await expect(page.getByLabel("Имя")).toHaveValue("");
  expect(await page.content()).not.toContain(first.email);
});

for (const action of ["save", "logout", "send code", "delete"] as const) {
  test(`a stale tab rechecks the session after a forbidden ${action} without retrying`, async ({
    page,
    context,
  }) => {
    await openProfile(page);
    const dialog = page.getByRole("dialog");
    if (action === "logout") await page.getByRole("button", { name: "Выйти из аккаунта" }).click();
    if (action === "send code" || action === "delete") {
      await page.getByRole("button", { name: "Удалить аккаунт" }).click();
    }
    if (action === "delete") {
      await dialog.getByRole("button", { name: "Получить код" }).click();
      await expect(dialog.getByLabel("Одноразовый код")).toBeVisible();
      await dialog.getByLabel("Одноразовый код").fill(await readCode(first.email, "deletion"));
    }
    await context.addCookies(second.cookies);
    const writes: number[] = [];
    page.on("response", (response) => {
      if (response.request().method() !== "GET" && response.url().includes("/api/v1/")) {
        writes.push(response.status());
      }
    });
    const button = {
      save: "Сохранить изменения",
      logout: "Выйти",
      "send code": "Получить код",
      delete: "Удалить навсегда",
    }[action];
    await page.getByRole("button", { name: button, exact: true }).click();
    await expectSecond(page);
    expect(writes).toEqual([403]);
  });
}

test("a forbidden write in the original session preserves the draft and reports the error", async ({
  page,
}) => {
  await openProfile(page);
  await page.route("**/api/v1/profile", (route) => route.fulfill({ status: 403 }));
  const checked = page.waitForResponse("**" + sessionPath);
  await page.getByRole("button", { name: "Сохранить изменения" }).click();
  expect((await checked).status()).toBe(200);
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Обновите страницу");
  await expect(page.getByLabel("Имя")).toHaveValue("Черновик");
});

test("returning to a tab keeps the same draft, hides it on failure and discards it on a switch", async ({
  page,
  context,
}) => {
  await openProfile(page);
  const resume = () => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.route("**" + sessionPath, (route) => route.abort(), { times: 1 });
  await resume();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "Не удалось проверить вход",
  );
  await expect(page.locator("dd")).toBeHidden();
  await page.getByRole("button", { name: "Повторить" }).click();
  await expect(page.getByLabel("Имя")).toBeVisible();
  await expect(page.getByLabel("Имя")).toHaveValue("Черновик");
  await context.addCookies(second.cookies);
  await resume();
  await expectSecond(page);
  await context.clearCookies();
  await resume();
  await expect(page).toHaveURL("/login");
});

test("a window without BroadcastChannel rechecks its session on focus", async ({
  page,
  context,
}) => {
  await page.addInitScript(() => Reflect.deleteProperty(window, "BroadcastChannel"));
  await openProfile(page);
  await context.addCookies(second.cookies);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expectSecond(page);
});

test("a late history check cannot override a newer session check", async ({ page }) => {
  await openProfile(page);
  await page.getByRole("button", { name: "Удалить аккаунт" }).click();
  await expect(page.getByRole("dialog")).toContainText(first.email);
  const delayed = Promise.withResolvers<void>();
  const pending = Promise.withResolvers<void>();
  let checks = 0;
  await page.route("**" + sessionPath, async (route) => {
    checks++;
    if (checks === 1) {
      pending.resolve();
      await delayed.promise;
      return route.fulfill({ status: 401 });
    }
    if (checks === 2) return route.fulfill({ status: 503 });
    return route.continue();
  });
  await page.evaluate(() =>
    window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })),
  );
  await pending.promise;
  await expect(page.locator("dd")).toBeHidden();
  await expect(page.locator("dialog[open]")).toBeHidden();
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  const retry = page.getByRole("button", { name: "Повторить" });
  await expect(retry).toBeVisible();
  const late = page.waitForResponse("**" + sessionPath);
  delayed.resolve();
  expect((await late).status()).toBe(401);
  await retry.click();
  await expect(page.getByLabel("Имя")).toBeVisible();
  await expect(page.getByLabel("Имя")).toHaveValue("Черновик");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("client navigation and history replace a layout from a different session", async ({
  page,
  context,
}) => {
  await context.addCookies(first.cookies);
  await page.goto("/app");
  const link = page.getByRole("link", { name: "Профиль" });
  await expect(link).toContainText(first.email);
  await context.addCookies(second.cookies);
  await link.click();
  await expectSecond(page);
  await page.goBack();
  await expect(link).toContainText(second.email);
  await page.goForward();
  await expectSecond(page);
});

test("personal exercises and workout selections stay with their session", async ({
  page,
  context,
}) => {
  await context.addCookies(first.cookies);
  const name = "Велозаезд Алисы";
  const endpoint = "/api/v1/exercises";
  await page.goto("/app/exercises?from=workout");
  await page.getByRole("button", { name: "Создать упражнение" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Название").fill(name);
  await dialog.getByRole("radio", { name: "Кардио" }).check();
  await dialog.getByRole("button", { name: "Создать и добавить" }).click();
  await expect(page).toHaveURL("/app/workouts/new");
  await expect(page.getByRole("list", { name: "Упражнения" })).toContainText(name);
  await page.getByRole("link", { name: "Добавить упражнение" }).click();
  await page.getByRole("button", { name: "Создать упражнение" }).click();
  await dialog.getByLabel("Название").fill("Черновик Алисы");
  await dialog.getByRole("radio", { name: "Кардио" }).check();
  await context.addCookies(second.cookies);
  const forbidden = page.waitForResponse(
    (response) => response.url().endsWith(endpoint) && response.request().method() === "POST",
  );
  await dialog.getByRole("button", { name: "Создать и добавить" }).click();
  expect((await forbidden).status()).toBe(403);
  await expect(page.getByRole("navigation")).toContainText(second.email);
  await expect(dialog).toHaveCount(0);
  const response = await page.goto("/app/exercises");
  const html = await response!.text();
  const json = await (await page.request.get(endpoint)).text();
  for (const body of [html, json]) {
    expect(body).not.toContain(name);
    expect(body).not.toContain("Черновик Алисы");
  }
  await page.getByRole("link", { name: "Вернуться к тренировке", exact: true }).click();
  await expect(page.getByText("Пока нет упражнений")).toBeVisible();
});

for (const method of ["PUT", "DELETE"]) {
  test(`a stale exercise dialog cannot send ${method} for another account`, async ({
    page,
    context,
  }) => {
    await context.addCookies(first.cookies);
    const name = `Упражнение Алисы ${method}`;
    const dialog = page.getByRole("dialog");
    await page.goto("/app/exercises");
    await page.getByRole("button", { name: "Создать упражнение" }).click();
    await dialog.getByLabel("Название").fill(name);
    await dialog.getByRole("radio", { name: "Кардио" }).check();
    await dialog.getByRole("button", { name: "Создать", exact: true }).click();
    const edit = method === "PUT";
    const action = edit ? "Изменить" : "Удалить";
    await page.getByRole("button", { name: `${action} упражнение «${name}»` }).click();
    if (edit) await dialog.getByLabel("Название").fill("Черновик Алисы");
    await context.addCookies(second.cookies);
    const writes: number[] = [];
    page.on("response", (response) => {
      if (response.request().method() === method) writes.push(response.status());
    });
    await dialog.getByRole("button", { name: edit ? "Сохранить" : "Удалить", exact: true }).click();
    await expect(page.getByRole("navigation")).toContainText(second.email);
    expect(writes).toEqual([403]);
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText(name)).toHaveCount(0);
  });
}

test("a stale start cannot create or display another account's workout", async ({
  page,
  context,
}) => {
  await context.addCookies(first.cookies);
  await page.goto("/app");
  const start = page.getByRole("main").getByRole("button", { name: "Начать тренировку" });
  await start.click();
  const time = page.locator("header time");
  await expect(time).toBeVisible();
  const startedAt = await time.getAttribute("datetime");
  await page.getByRole("link", { name: "Свернуть" }).click();
  await expect(start).toBeVisible();
  await context.addCookies(second.cookies);
  const rejected = page.waitForResponse("**/api/v1/workouts");
  await start.click();
  expect((await rejected).status()).toBe(403);
  await expect(page.getByRole("navigation")).toContainText(second.email);
  const response = await page.goto("/app/workouts/new");
  expect(await response!.text()).not.toContain(startedAt!);
  await expect(start).toBeVisible();
  await expect(time).toHaveCount(0);
  expect((await page.request.get("/api/v1/workouts/active")).status()).toBe(204);

  await context.clearCookies();
  await start.click();
  await expect(page).toHaveURL("/login");
});
