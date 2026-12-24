import { expect, test } from "@playwright/test";
import { authenticate, newAddress, testOptions } from "./auth";

test.use(testOptions);

for (const width of [390, 1440]) {
  test(`save, edit and clear the profile at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    const email = newAddress();
    await authenticate(page, email);
    await page.goto("/app");
    const link = page.getByRole("link", { name: "Профиль" });
    await link.click();
    const name = page.getByRole("textbox", { name: "Имя" });
    const save = page.getByRole("button", { name: "Сохранить изменения" });
    const accountEmail = page.getByRole("definition");
    await expect(accountEmail).toHaveText(email);
    const feedback = page.getByRole("link", { name: /Обратная связь/ });
    await expect(feedback).toBeVisible();
    await expect(feedback).toHaveAttribute(
      "href",
      "mailto:ktp211zdv@yandex.ru?subject=" + encodeURIComponent("Отзыв о Fitlix"),
    );
    await expect(page.getByRole("textbox")).toHaveCount(1);
    await expect(name).toHaveValue("");
    await expect(save).toBeDisabled();
    await name.fill("  Алексей  ");
    const request = page.waitForRequest("**/api/v1/profile");
    await save.click();
    const patch = await request;
    expect(patch.method()).toBe("PATCH");
    expect(patch.postDataJSON()).toEqual({ name: "Алексей" });
    expect(patch.headers()["x-csrf-token"]).toBeTruthy();
    await expect(page.getByRole("status")).toHaveText("Изменения сохранены");
    await expect(link.getByText("А", { exact: true })).toBeVisible();
    await expect(name).toHaveValue("Алексей");
    await expect(save).toBeDisabled();
    if (width >= 1024) {
      await expect(link.getByText("Алексей")).toBeVisible();
      await expect(link.getByText(email)).toBeVisible();
    }

    const response = await page.reload();
    expect(response?.headers()["cache-control"]).toContain("no-store");
    expect(await response?.text()).toContain("Алексей");
    await expect(name).toHaveValue("Алексей");
    await name.fill("Мария");
    await name.press("Enter");
    await expect(save).toBeDisabled();
    await expect(page.getByRole("status")).toHaveText("Изменения сохранены");
    await expect(link.getByText("М", { exact: true })).toBeVisible();
    await page.getByRole("navigation").getByRole("link", { name: "Главная" }).click();
    await expect(page).toHaveURL("/app");
    await link.click();
    await expect(name).toHaveValue("Мария");
    await name.fill("   ");
    await save.click();
    await expect(link.locator("svg")).toBeVisible();
    await page.reload();
    await expect(name).toHaveValue("");
    await expect(accountEmail).toHaveText(email);
    await expect(save).toBeDisabled();
  });
}

test("profile validates names and preserves the draft across failed saves", async ({ page }) => {
  await authenticate(page);
  await page.goto("/app/profile");
  const name = page.getByLabel("Имя");
  const save = page.getByRole("button", { name: "Сохранить изменения" });
  const alert = page.getByRole("main").getByRole("alert");
  const path = "**/api/v1/profile";
  await name.fill("я".repeat(81));
  await expect(name).toHaveAttribute("aria-invalid", "true");
  await expect(save).toBeDisabled();
  await name.fill("Саша");
  await page.route(path, (route) => route.abort(), { times: 1 });
  await save.click();
  await expect(alert).toContainText("Не удалось сохранить имя");
  await expect(name).toHaveValue("Саша");
  const retry = page.getByRole("button", { name: "Повторить сохранение" });
  const delivery = Promise.withResolvers<void>();
  await page.route(
    path,
    async (route) => {
      await delivery.promise;
      await route.fulfill({ status: 503 });
    },
    { times: 1 },
  );
  await retry.click();
  await expect(page.getByRole("button", { name: "Сохраняем…" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Выйти из аккаунта" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Удалить аккаунт" })).toBeDisabled();
  await expect(name).not.toBeEditable();
  delivery.resolve();
  await expect(alert).toContainText("Не удалось сохранить имя");
  await expect(name).toHaveValue("Саша");
  await retry.click();
  await expect(page.getByRole("status")).toHaveText("Изменения сохранены");
  await expect(alert).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Профиль" })).toContainText("Саша");
  await name.fill("Саша П.");
  await page.context().clearCookies();
  await save.click();
  await expect(page).toHaveURL("/login");
});

test("long profile data fits the diary at every breakpoint", async ({ page }) => {
  const email = "a".repeat(23) + newAddress();
  await authenticate(page, email);
  await page.goto("/app/profile");
  const name = "Ю".repeat(80);
  await page.getByLabel("Имя").fill(name);
  await page.getByRole("button", { name: "Сохранить изменения" }).click();
  const link = page.getByRole("link", { name: "Профиль" });
  await expect(link.getByText(name)).toBeVisible();
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(page.locator("dd")).toHaveText(email);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    if (width >= 1024) {
      await expect(link.getByText(name)).toHaveCSS("text-overflow", "ellipsis");
      await expect(link.getByText(email)).toHaveCSS("text-overflow", "ellipsis");
    }
  }
});
