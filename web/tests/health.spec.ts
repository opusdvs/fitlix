import { expect, test } from "@playwright/test";
import { testOptions } from "./auth";

test.use(testOptions);

for (const width of [390, 1280]) {
  test(`SSR and browser health check at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const response = await page.goto("/status");
    expect(response?.status()).toBe(200);
    expect(await response?.text()).toContain("<h1>Все сервисы доступны</h1>");
    await expect(page.getByText("Проверено на сервере")).toBeVisible();
    const health = page.waitForResponse("/api/v1/health");
    await page.getByRole("button", { name: "Проверить ещё раз" }).click();
    expect((await health).status()).toBe(200);
    await expect(page.getByText(/Проверка из браузера/)).toBeVisible();
    await expect(page.getByRole("heading", { name: "Все сервисы доступны" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
  });
}
