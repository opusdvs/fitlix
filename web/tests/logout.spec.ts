import { expect, test } from "@playwright/test";
import { authenticate, newAddress, testOptions } from "./auth";

test.use(testOptions);

const sessionPath = "/api/v1/auth/session";

for (const width of [390, 1440]) {
  test(`confirm logout in all diary tabs at ${width}px`, async ({ page, context }) => {
    await page.setViewportSize({ width, height: 844 });
    const email = newAddress();
    await authenticate(page, email);
    const [cookie] = await context.cookies();
    await page.goto("/app");
    await page.getByRole("link", { name: "Профиль" }).click();
    const other = await context.newPage();
    await other.goto("/app/calendar");
    await expect(other.getByRole("heading", { name: "Календарь" })).toBeVisible();

    const draft = page.getByLabel("Имя");
    await draft.fill("Мария");
    const open = page.getByRole("button", { name: "Выйти из аккаунта" });
    const dialog = page.getByRole("dialog", { name: "Выйти из аккаунта?" });
    await open.click();
    await expect(dialog).toContainText("во всех вкладках этого браузера");
    await expect(dialog).toContainText("Несохранённые изменения будут потеряны");
    await dialog.getByRole("button", { name: "Отмена" }).click();
    await expect(open).toBeFocused();
    await expect(draft).toHaveValue("Мария");
    await expect(other).toHaveURL("/app/calendar");
    expect((await page.request.get(sessionPath)).status()).toBe(200);

    await open.click();
    const response = page.waitForResponse("**" + sessionPath);
    await dialog.getByRole("button", { name: "Выйти" }).click();
    const result = await response;
    expect(result.request().method()).toBe("DELETE");
    expect(result.request().headers()["x-csrf-token"]).toBeTruthy();
    expect(result.request().postData()).toBeNull();
    expect(result.status()).toBe(204);
    for (const tab of [page, other]) {
      await expect(tab).toHaveURL("/login");
      await expect(tab.getByRole("heading", { level: 1 })).toHaveText("Вход в Fitlix");
      await expect(tab.getByText(email)).toHaveCount(0);
    }
    expect(await context.cookies()).toHaveLength(0);
    await page.goBack();
    await expect(page).toHaveURL("/login");
    await expect(page.getByText(email)).toHaveCount(0);
    await context.addCookies([cookie]);
    expect((await page.request.get(sessionPath)).status()).toBe(401);
    await page.goto("/app/profile");
    await expect(page).toHaveURL("/login");
  });
}

test("logout preserves unsaved edits on failure and allows a retry", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await authenticate(page);
  await page.goto("/app/profile");
  const draft = page.getByLabel("Имя");
  await draft.fill("Мария");
  const open = page.getByRole("button", { name: "Выйти из аккаунта" });
  const dialog = page.getByRole("dialog");
  const path = "**" + sessionPath;
  await page.route(path, (route) => route.abort(), { times: 1 });
  await open.click();
  await dialog.getByRole("button", { name: "Выйти" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Не удалось выйти");
  await page.keyboard.press("Escape");
  await expect(draft).toHaveValue("Мария");

  const delivery = Promise.withResolvers<void>();
  await page.route(
    path,
    async (route) => {
      await delivery.promise;
      await route.fulfill({ status: 503 });
    },
    { times: 1 },
  );
  await open.click();
  await dialog.getByRole("button", { name: "Выйти" }).click();
  await expect(dialog.getByRole("button", { name: "Выходим…" })).toBeDisabled();
  await expect(dialog.getByRole("button", { name: "Отмена" })).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  delivery.resolve();
  await expect(dialog.getByRole("alert")).toContainText("Не удалось выйти");
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await dialog.getByRole("button", { name: "Повторить выход" }).click();
  await expect(page).toHaveURL("/login");
});

test("an already missing session ends the diary in every tab", async ({ page, context }) => {
  await authenticate(page);
  await page.goto("/app/profile");
  const other = await context.newPage();
  await other.goto("/app");
  await context.clearCookies();
  await page.getByRole("button", { name: "Выйти из аккаунта" }).click();
  const response = page.waitForResponse("**" + sessionPath);
  await page.getByRole("dialog").getByRole("button", { name: "Выйти" }).click();
  expect((await response).status()).toBe(401);
  await expect(page).toHaveURL("/login");
  await expect(other).toHaveURL("/login");
});
