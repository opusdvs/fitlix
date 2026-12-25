import { expect, test } from "@playwright/test";
import { authenticate, checkPublicEntry, newAddress, testOptions } from "./auth";
import { leavePendingWorkout, expectDraftOnDevice } from "./pending-workout";
import { addExercise } from "./picker";

test.use(testOptions);

const sessionPath = "/api/v1/auth/session";
const resume = "Вернуться к тренировке";
const discard = "Выйти без сохранения";

for (const width of [390, 1440]) {
  test(`confirm logout in all diary tabs at ${width}px`, async ({ page, context }) => {
    await page.setViewportSize({ width, height: 844 });
    const email = newAddress();
    await authenticate(page, email);
    const [cookie] = await context.cookies();
    await page.goto("/app/exercises?from=workout");
    await addExercise(page, "Бег");
    await page.getByRole("link", { name: "Свернуть" }).click();
    await page.getByRole("link", { name: "Профиль" }).click();
    const draft = page.getByLabel("Имя");
    await draft.fill("Мария");
    const open = page.getByRole("button", { name: "Выйти из аккаунта" });
    const dialog = page.getByRole("dialog", { name: "Выйти из аккаунта?" });
    await open.click();
    await expect(dialog).toContainText("во всех вкладках этого браузера");
    await dialog.getByRole("button", { name: "Отмена" }).click();
    await expect(open).toBeFocused();
    await expect(draft).toHaveValue("Мария");

    const recording = await context.newPage();
    await leavePendingWorkout(recording);
    await expectDraftOnDevice(page, true);
    const other = await context.newPage();
    await other.goto("/app/calendar");
    await expect(other.getByRole("heading", { name: "Календарь" })).toBeVisible();

    await open.click();
    await expect(dialog).toContainText(
      "Есть несохранённые изменения тренировки. Если выйти сейчас, правки на этом устройстве будут потеряны.",
    );
    await expect(dialog.getByRole("button", { name: resume })).toBeFocused();
    await expect(dialog.getByRole("button", { name: discard })).toBeVisible();
    if (width === 390) await expect(dialog).toHaveCSS("width", "358px");
    await page.keyboard.press("Escape");
    await expect(open).toBeFocused();
    await expect(draft).toHaveValue("Мария");
    await expect(other).toHaveURL("/app/calendar");
    await expectDraftOnDevice(page, true);
    expect((await page.request.get(sessionPath)).status()).toBe(200);

    await open.click();
    const response = page.waitForResponse("**" + sessionPath);
    await dialog.getByRole("button", { name: discard }).click();
    const result = await response;
    expect(result.request().method()).toBe("DELETE");
    expect(result.request().headers()["x-csrf-token"]).toBeTruthy();
    expect(result.request().postData()).toBeNull();
    expect(result.status()).toBe(204);
    for (const tab of [page, other, recording]) {
      await expect(tab).toHaveURL("/login");
      await expect(tab.getByRole("heading", { level: 1 })).toHaveText("Вход в Fitlix");
      await expect(tab.getByText(email)).toHaveCount(0);
    }
    await expectDraftOnDevice(page, false);
    expect(await context.cookies()).toHaveLength(0);
    await page.goBack();
    await expect(page).toHaveURL("/login");
    await expect(page.getByText(email)).toHaveCount(0);

    const reopened = await context.newPage();
    await reopened.setViewportSize({ width, height: 844 });
    await checkPublicEntry(reopened, email);

    await context.addCookies([cookie]);
    expect((await page.request.get(sessionPath)).status()).toBe(401);
    await checkPublicEntry(reopened, email);
    await page.goto("/app/profile");
    await expect(page).toHaveURL("/login");
  });
}

test("logout preserves unsaved edits on failure and allows a retry", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await authenticate(page);
  const recording = await page.context().newPage();
  await leavePendingWorkout(recording);
  await recording.close();
  await page.goto("/app/profile");
  const draft = page.getByLabel("Имя");
  await draft.fill("Мария");
  const open = page.getByRole("button", { name: "Выйти из аккаунта" });
  const dialog = page.getByRole("dialog");
  const path = "**" + sessionPath;
  await page.route(path, (route) => route.fulfill({ status: 403 }), { times: 1 });
  await open.click();
  await dialog.getByRole("button", { name: discard }).click();
  await expect(dialog.getByRole("alert")).toContainText("Не удалось подтвердить запрос");
  await expectDraftOnDevice(page, true);
  await page.keyboard.press("Escape");

  await page.route(path, (route) => route.abort(), { times: 1 });
  await open.click();
  await dialog.getByRole("button", { name: discard }).click();
  await expect(dialog.getByRole("alert")).toContainText("Не удалось выйти");
  await expectDraftOnDevice(page, true);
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
  await dialog.getByRole("button", { name: discard }).click();
  await expect(dialog.getByRole("button", { name: "Выходим…" })).toBeDisabled();
  await expect(dialog.getByRole("button", { name: resume })).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  delivery.resolve();
  await expect(dialog.getByRole("alert")).toContainText("Не удалось выйти");
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await dialog.getByRole("button", { name: "Повторить выход" }).click();
  await expect(page).toHaveURL("/login");
  await expectDraftOnDevice(page, false);
});

test("a draft created during confirmation requires explicit discard even on a missing session", async ({
  page,
  context,
}) => {
  await authenticate(page);
  await page.goto("/app/profile");
  await page.getByRole("button", { name: "Выйти из аккаунта" }).click();
  const dialog = page.getByRole("dialog");
  const logout = dialog.getByRole("button", { name: "Выйти", exact: true });
  await expect(logout).toBeVisible();
  const other = await context.newPage();
  await leavePendingWorkout(other);
  await logout.click();
  await expect(dialog.getByRole("button", { name: resume })).toBeFocused();
  expect((await page.request.get(sessionPath)).status()).toBe(200);
  await expectDraftOnDevice(page, true);
  await context.clearCookies();
  const response = page.waitForResponse("**" + sessionPath);
  await dialog.getByRole("button", { name: discard }).click();
  expect((await response).status()).toBe(401);
  await expect(page).toHaveURL("/login");
  await expect(other).toHaveURL("/login");
  await expectDraftOnDevice(page, false);
});
