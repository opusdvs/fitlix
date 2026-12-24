import { expect, test } from "@playwright/test";
import { testOptions } from "./auth";

test.use(testOptions);

for (const width of [320, 390, 768, 1024, 1440]) {
  test(`public diary preview at ${width}px`, async ({ page }) => {
    const height = width === 320 ? 568 : width === 1440 ? 900 : 844;
    await page.setViewportSize({ width, height });
    const response = await page.goto("/");
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Дневник тренировок");
    await expect(page.getByText(/Записывайте подходы, следите за регулярностью/)).toBeVisible();
    await expect(page.getByText("ЖИМ ШТАНГИ ЛЁЖА")).toBeVisible();
    await expect(page.getByText("18 ДЕК", { exact: true })).toBeVisible();
    await expect(page.getByText("70 кг × 12")).toBeVisible();
    await expect(page.getByText("+2 повтора")).toBeVisible();
    await expect(page.getByText("15 декабря", { exact: true })).toBeVisible();
    await expect(page.getByText("70 кг × 10")).toBeVisible();
    const week = page.getByRole("region", { name: "Тренировки по дням" });
    if (width < 1024) {
      await expect(week).toBeHidden();
    } else {
      await expect(week.getByText("2 тренировки")).toBeVisible();
      await expect(week.getByText("14–20 декабря")).toBeVisible();
      await expect(week.getByRole("time")).toHaveText(["14", "15", "16", "17", "18", "19", "20"]);
      await expect(week.getByLabel(/1 тренировка/)).toHaveText(["15", "18"]);
      await expect(week.locator('time[data-marked="true"]')).toHaveText(["15", "18"]);
      await expect(week.getByRole("button")).toHaveCount(0);
    }
    await expect(page.getByText("Бесплатно. Для входа нужна только почта.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Войти или зарегистрироваться" })).toHaveAttribute(
      "href",
      "/login",
    );
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
}

test("login and feedback are accessible by keyboard without JavaScript", async ({ browser }) => {
  const page = await browser.newPage({ ...testOptions, javaScriptEnabled: false });
  await page.goto("/");
  const feedback = page.getByRole("link", { name: /Обратная связь/ });
  const email = "mailto:ktp211zdv@yandex.ru?subject=" + encodeURIComponent("Отзыв о Fitlix");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Войти или зарегистрироваться" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(feedback).toBeFocused();
  await expect(feedback).toContainText("ktp211zdv@yandex.ru");
  await expect(feedback).toHaveAttribute("href", email);
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/login");
  await expect(page.getByLabel("Электронная почта")).toBeVisible();
  await expect(feedback).toHaveAttribute("href", email);
  await page.close();
});
