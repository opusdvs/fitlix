import { expect, test } from "@playwright/test";
import { authenticate, newAddress, readCode, testOptions } from "./auth";
import { leavePendingWorkout, expectDraftOnDevice } from "./pending-workout";

test.use(testOptions);

const sessionPath = "/api/v1/auth/session";
const codes = "**/api/v1/account/deletion-codes";
const confirm = "**/api/v1/account/deletion";

for (const width of [390, 1440]) {
  test(`delete an account using its email code at ${width}px`, async ({ page, context }) => {
    await page.setViewportSize({ width, height: 844 });
    const email = newAddress();
    await authenticate(page, email);
    const [cookie] = await context.cookies();
    const session = await (await page.request.get(sessionPath)).json();
    await page.goto("/app/profile");
    const recording = await context.newPage();
    await leavePendingWorkout(recording);
    await expectDraftOnDevice(page, true);
    const other = await context.newPage();
    await other.goto("/app/calendar");
    await expect(other.getByRole("heading", { name: "Календарь" })).toBeVisible();

    const name = page.getByLabel("Имя");
    await name.fill("Мария");
    const open = page.getByRole("button", { name: "Удалить аккаунт" });
    const dialog = page.getByRole("dialog", { name: "Удалить аккаунт?" });
    const cancel = dialog.getByRole("button", { name: "Отмена" });
    const remove = dialog.getByRole("button", { name: "Удалить навсегда" });
    await open.click();
    await expect(dialog).toContainText("удалены навсегда");
    await expect(dialog).toContainText("на всех устройствах");
    await expect(dialog).toContainText(email);
    await expect(remove).toHaveCount(0);
    await cancel.click();
    await expect(open).toBeFocused();
    await expect(name).toHaveValue("Мария");
    await page.getByRole("button", { name: "Сохранить изменения" }).click();
    await expect(page.getByRole("status")).toHaveText("Изменения сохранены");
    await open.click();
    const sent = page.waitForResponse(codes);
    await dialog.getByRole("button", { name: "Получить код" }).click();
    const request = (await sent).request();
    expect((await sent).status()).toBe(204);
    expect(request.method()).toBe("POST");
    expect(request.postData()).toBeNull();
    expect(request.headers()["x-csrf-token"]).toBe(session.csrfToken);
    const field = dialog.getByLabel("Одноразовый код");
    await expect(field).toBeFocused();
    await expect(dialog.getByRole("button", { name: /Отправить ещё раз через/ })).toBeDisabled();
    const code = await readCode(email, "deletion");
    await field.fill(code.slice(0, 5));
    await expect(remove).toBeDisabled();
    await field.fill(code === "000000" ? "000001" : "000000");
    await remove.click();
    await expect(dialog.getByRole("alert")).toContainText("Код неверен");
    expect((await page.request.get(sessionPath)).status()).toBe(200);
    await field.fill(code);
    await page.keyboard.press("Escape");
    await expect(name).toHaveValue("Мария");
    await open.click();
    await expect(field).toHaveValue("");
    await field.fill(code);
    const response = page.waitForResponse(confirm);
    await remove.click();
    const result = await response;
    expect(result.request().method()).toBe("POST");
    expect(result.request().headers()["x-csrf-token"]).toBe(session.csrfToken);
    expect(result.request().postDataJSON()).toEqual({ code });
    expect(result.status()).toBe(204);
    for (const tab of [page, other, recording]) {
      await expect(tab).toHaveURL("/login");
      await expect(tab.getByText(email)).toHaveCount(0);
    }
    await expect(page.getByRole("status")).toHaveText("Аккаунт удалён");
    await expectDraftOnDevice(page, false);
    expect(await context.cookies()).toHaveLength(0);
    await page.reload();
    await expect(page.getByText("Аккаунт удалён")).toBeHidden();
    await context.addCookies([cookie]);
    expect((await page.request.get(sessionPath)).status()).toBe(401);
    await page.goto("/app/profile");
    await expect(page).toHaveURL("/login");
    await authenticate(page, email);
    const fresh = await (await page.request.get(sessionPath)).json();
    expect(fresh.userId).not.toBe(session.userId);
    expect(fresh.name).toBeNull();
  });
}

test("retry delivery and confirmation safely on a small screen", async ({ page, context }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await authenticate(page, "a".repeat(23) + newAddress());
  await page.clock.install({ time: new Date("2026-01-01T10:00:00Z") });
  await page.goto("/app/profile");
  await page.clock.pauseAt(new Date("2026-01-01T10:05:00Z"));
  await page.getByRole("button", { name: "Удалить аккаунт" }).click();
  const dialog = page.getByRole("dialog");
  await page.route(codes, (route) => route.abort(), { times: 1 });
  await dialog.getByRole("button", { name: "Получить код" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Не удалось отправить код");
  await page.route(
    codes,
    (route) => route.fulfill({ status: 429, headers: { "Retry-After": "75" } }),
    { times: 1 },
  );
  await dialog.getByRole("button", { name: "Повторить отправку" }).click();
  await expect(dialog.getByRole("button", { name: "Отправить ещё раз через 1:15" })).toBeDisabled();
  const field = dialog.getByLabel("Одноразовый код");
  await field.fill("001234");
  await page.clock.fastForward(75_000);
  await page.route(codes, (route) => route.fulfill({ status: 204 }), { times: 1 });
  await dialog.getByRole("button", { name: "Отправить код ещё раз" }).click();
  await expect(field).toHaveValue("");
  await field.fill("012345");
  const delivery = Promise.withResolvers<void>();
  await page.route(
    confirm,
    async (route) => {
      await delivery.promise;
      await route.fulfill({ status: 503 });
    },
    { times: 1 },
  );
  const remove = dialog.getByRole("button", { name: "Удалить навсегда" });
  await remove.click();
  await expect(dialog.getByRole("button", { name: "Удаляем…" })).toBeDisabled();
  await expect(dialog.getByRole("button", { name: "Отмена" })).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  delivery.resolve();
  await expect(dialog.getByRole("alert")).toContainText("Не удалось подтвердить удаление");
  await expect(field).toHaveValue("012345");
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await context.clearCookies();
  await remove.click();
  await expect(page).toHaveURL("/login");
  await expect(page.getByText("Аккаунт удалён")).toBeHidden();
});
