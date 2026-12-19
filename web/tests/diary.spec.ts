import { expect, test } from "@playwright/test";
import { testAccount, testOptions } from "./auth";

const routes = [
  ["/app", "Мой дневник", "Начните тренировку"],
  ["/app/calendar", "Календарь", "Нет тренировок"],
  ["/app/profile", "Профиль", "Личные данные"],
  ["/app/workouts/new", "Новая тренировка", "Пока нет упражнений"],
  ["/app/exercises", "Упражнения", "Каталог пока пуст"],
];

test.use({ ...testOptions, timezoneId: "Europe/Moscow" });
let account: Awaited<ReturnType<typeof testAccount>>;
test.beforeAll(async ({ browser }) => {
  account = await testAccount(browser);
});
test.beforeEach(async ({ context }) => context.addCookies(account.cookies));

for (const width of [320, 390, 768, 1024, 1440]) {
  test(`direct links and navigation at ${width}px`, async ({ page }) => {
    const height = width === 320 ? 568 : width === 1440 ? 900 : 844;
    const mobile = width < 1024;
    await page.setViewportSize({ width, height });
    const nav = page.getByRole("navigation", { name: "Основная навигация" });

    for (const [path, title, empty] of routes) {
      await page.goto(path);
      await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();
      await expect(page.getByRole("main").getByText(empty, { exact: true })).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      const links = page.getByRole("link");
      const heights = await links.evaluateAll((items) =>
        items.map((item) => item.getBoundingClientRect().height),
      );
      expect(Math.min(...heights)).toBeGreaterThanOrEqual(44);

      if (mobile && (path === "/app/workouts/new" || path === "/app/exercises")) {
        await expect(nav).toHaveCount(0);
        continue;
      }

      await expect(page.locator('a[aria-current="page"]:visible')).toHaveAttribute("href", path);
      if (mobile) {
        await expect(nav.getByRole("link")).toHaveText(["Главная", "Начать", "Календарь"]);
        await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
        const bottom = await nav.boundingBox();
        expect(bottom!.y + bottom!.height).toBe(height);
        const main = await page.getByRole("main").boundingBox();
        expect(main!.y + main!.height).toBeLessThanOrEqual(bottom!.y);
      } else {
        expect((await nav.boundingBox())!.width).toBe(264);
        await expect(nav.getByRole("link", { name: "Упражнения" })).toBeVisible();
      }
    }
  });
}

for (const width of [390, 1440]) {
  test(`navigates through the diary and browser history at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const link = (name: string) => page.getByRole("link", { name, exact: true });
    const nav = page.getByRole("navigation");

    await page.goto("/");
    await link("Открыть дневник").click();
    await expect(page).toHaveURL("/app");
    await link("Открыть календарь").click();
    await expect(nav.getByRole("link", { name: "Календарь" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await page.goBack();
    await expect(page).toHaveURL("/app");
    await page.goForward();
    await expect(page).toHaveURL("/app/calendar");
    await link("Профиль").click();
    await expect(page).toHaveURL("/app/profile");

    await nav.getByRole("link", { name: /^Начать/ }).click();
    await expect(page).toHaveURL("/app/workouts/new");
    await link("Открыть каталог").click();
    await expect(page).toHaveURL("/app/exercises");
    await link("Вернуться к тренировке").click();
    await link("Свернуть").click();
    await expect(page).toHaveURL("/app");
    await page.getByRole("main").getByRole("link", { name: "Начать тренировку" }).click();
    await expect(page).toHaveURL("/app/workouts/new");
  });
}

test("keyboard navigation and the local calendar at a UTC month boundary", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date("2024-02-29T22:30:00Z"));
  await page.goto("/app");
  await expect(page.locator("time")).toHaveCount(7);
  await expect(page.locator('time[aria-current="date"]')).toHaveAttribute("datetime", "2024-03-01");

  const open = page.getByRole("link", { name: "Открыть календарь" });
  await page.getByRole("link", { name: "Профиль" }).focus();
  await page.keyboard.press("Tab");
  await expect(open).toBeFocused();
  await expect(open).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Март 2024" })).toBeVisible();
  await expect(page.locator("time")).toHaveCount(31);
  await expect(page.locator('time[aria-current="date"]')).toHaveText("1");
  await expect(page.getByRole("heading", { name: "1 марта, пятница" })).toBeVisible();
});

test("updates the open calendar at local midnight", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-31T20:59:00Z") });
  await page.goto("/app/calendar");
  const currentDay = page.locator('time[aria-current="date"]');
  await expect(currentDay).toHaveAttribute("datetime", "2026-12-31");
  await page.clock.fastForward(61_000);
  await expect(currentDay).toHaveAttribute("datetime", "2027-01-01");
  await expect(page.getByRole("heading", { name: "Январь 2027" })).toBeVisible();
});
