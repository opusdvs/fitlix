import { expect, test } from "@playwright/test";
import { testAccount, testOptions } from "./auth";

const routes = [
  ["/app", "Мой дневник", "Начните тренировку"],
  ["/app/calendar", "Календарь", "Нет тренировок"],
  ["/app/profile", "Профиль", "Личные данные"],
  ["/app/workouts/new", "Новая тренировка", "Пока нет упражнений"],
  ["/app/exercises", "Упражнения", "Бег"],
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

    for (const [path, title, content] of routes) {
      const response = await page.goto(path);
      await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();
      await expect(page.getByRole("main").getByText(content, { exact: true })).toBeVisible();
      if (path === "/app/workouts/new") {
        await expect(
          page.getByRole("main").getByRole("button", { name: "Начать тренировку" }),
        ).toBeVisible();
        await expect(page.locator("header span").filter({ hasText: /\d/ })).toBeVisible();
      }
      if (path === "/app/exercises") {
        const catalog = page.getByRole("main");
        await expect(catalog.getByRole("heading", { level: 2 })).toHaveText(["Силовые", "Кардио"]);
        const strength = catalog.getByRole("list", { name: "Силовые" }).getByRole("listitem");
        const cardio = catalog.getByRole("list", { name: "Кардио" }).getByRole("listitem");
        await expect(strength).toHaveCount(32);
        await expect(cardio).toHaveText([
          "Бег",
          "Велотренажёр",
          "Гребной тренажёр",
          "Езда на велосипеде",
          "Плавание",
          "Прыжки со скакалкой",
          "Ходьба",
          "Эллиптический тренажёр",
        ]);
        await expect(catalog.getByRole("button", { name: /^Показать технику/ })).toHaveCount(40);
        await expect(strength.locator("small")).toHaveCount(32);
        await expect(cardio.locator("small")).toHaveCount(0);
        const benchPress = strength.getByRole("button", {
          name: "Показать технику упражнения «Жим штанги лёжа»",
        });
        await expect(benchPress.getByText("Грудь", { exact: true })).toBeVisible();
        await expect(benchPress).toHaveAccessibleDescription("Грудь");
        const strengthNames = await strength.locator("strong").allTextContents();
        expect(strengthNames).toEqual(strengthNames.toSorted((a, b) => a.localeCompare(b, "ru")));
        expect(strengthNames).toContain("Жим штанги лёжа");
        const names = [...strengthNames, ...(await cardio.allTextContents())];
        expect(new Set(names).size).toBe(40);
        const html = await response!.text();
        for (const name of names) expect(html).toContain(name);
      }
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
        await expect(nav.locator("a, button")).toHaveText(["Главная", "Начать", "Календарь"]);
        const colors = await nav.getByRole("button", { name: "Начать" }).evaluate((button) => {
          const style = getComputedStyle(button);
          return [style.color, style.backgroundColor];
        });
        expect(colors[0]).not.toBe(colors[1]);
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

    await nav.getByRole("button", { name: /^Начать/ }).click();
    await expect(page).toHaveURL("/app/workouts/new");
    const active = page.getByRole("heading", { name: "Активная тренировка" });
    await expect(active).toBeVisible();
    const started = await page.locator("header time").getAttribute("datetime");
    expect(started).toMatch(/\+03:00$/);
    await link("Открыть каталог").click();
    await expect(page).toHaveURL("/app/exercises?from=workout");
    await link("Вернуться к тренировке").click();
    await link("Свернуть").click();
    await expect(page).toHaveURL("/app");
    await page.getByRole("main").getByRole("button", { name: "Начать тренировку" }).click();
    await expect(page).toHaveURL("/app/workouts/new");
    await expect(active).toBeVisible();
    await expect(page.locator("header time")).toHaveAttribute("datetime", started!);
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

for (const width of [320, 1440]) {
  test(`searches and filters the exercise catalog at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 900 });
    await page.goto("/app/exercises");
    const catalog = page.getByRole("main");
    const search = catalog.getByRole("searchbox", { name: "Поиск по названию" });
    const all = catalog.getByRole("radio", { name: "Все" });
    const strength = catalog.getByRole("radio", { name: "Силовые" });
    const group = catalog.getByRole("combobox", { name: "Группа мышц" });
    const reset = catalog.getByRole("button", { name: "Сбросить" });
    const rows = catalog.getByRole("listitem");
    const headings = catalog.getByRole("heading", { level: 2 });

    await expect(reset).toHaveCount(0);
    await search.fill("ЛЕЖА жим");
    await expect(rows.locator("strong")).toHaveText(["Жим гантелей лёжа", "Жим штанги лёжа"]);
    await expect(headings).toHaveText(["Силовые"]);
    await expect(catalog.getByRole("status")).toHaveText("Найдено 2 из 40");

    await search.clear();
    await group.selectOption({ label: "Грудь" });
    await expect(strength).toBeChecked();
    await expect(rows).toHaveCount(6);
    await all.check();
    await expect(group).toHaveValue("");
    await expect(rows).toHaveCount(40);

    await group.selectOption({ label: "Ноги" });
    await search.fill("жим");
    await expect(rows.locator("strong")).toHaveText(["Жим ногами"]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await rows.getByRole("button").click();
    await expect(page.getByRole("dialog", { name: "Жим ногами" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(rows.getByRole("button")).toBeFocused();
    await expect(search).toHaveValue("жим");
    await expect(group).toHaveValue("legs");

    await strength.press("ArrowRight");
    await expect(catalog.getByRole("radio", { name: "Кардио" })).toBeChecked();
    await expect(group).toHaveCount(0);
    await expect(headings).toHaveText(["Ничего не найдено"]);
    await expect(rows).toHaveCount(0);
    await search.clear();
    await expect(headings).toHaveText(["Кардио"]);
    await expect(rows).toHaveCount(8);
    await strength.check();
    await expect(group).toHaveValue("");
    await expect(rows).toHaveCount(32);

    await group.selectOption({ label: "Ноги" });
    await search.fill("бег");
    await expect(headings).toHaveText(["Ничего не найдено"]);
    await reset.click();
    await expect(search).toBeFocused();
    await expect(search).toHaveValue("");
    await expect(all).toBeChecked();
    await expect(group).toHaveValue("");
    await expect(reset).toHaveCount(0);
    await expect(headings).toHaveText(["Силовые", "Кардио"]);
    await expect(rows).toHaveCount(40);
  });
}

test("plays only the open exercise and restores keyboard focus after closing", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.install();
  await page.goto("/app/exercises");
  const trigger = page.getByRole("button", { name: "Показать технику упражнения «Бег»" });
  const preview = await trigger.innerHTML();
  await trigger.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Бег" });
  const stage = dialog.getByRole("img");
  const initial = await stage.innerHTML();
  await expect.poll(() => stage.innerHTML()).not.toBe(initial);
  await dialog.getByRole("button", { name: "Пауза" }).click();
  const resume = dialog.getByRole("button", { name: "Продолжить" });
  await expect(resume).toBeVisible();
  const paused = await stage.innerHTML();
  await page.clock.runFor(250);
  expect(await stage.innerHTML()).toBe(paused);
  await resume.click();
  await expect.poll(() => stage.innerHTML()).not.toBe(paused);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  expect(await trigger.innerHTML()).toBe(preview);
});

test("supports manual playback with reduced motion at 320px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.install();
  await page.goto("/app/exercises");
  const name = "Жим гантелей на наклонной скамье";
  await page.getByRole("button", { name: `Показать технику упражнения «${name}»` }).click();
  const dialog = page.getByRole("dialog", { name });
  const stage = dialog.getByRole("img");
  const still = await stage.innerHTML();
  await page.clock.runFor(250);
  expect(await stage.innerHTML()).toBe(still);
  expect(await dialog.evaluate((el) => el.scrollWidth)).toBe(
    await dialog.evaluate((el) => el.clientWidth),
  );
  await dialog.getByRole("button", { name: "Воспроизвести" }).click();
  await expect.poll(() => stage.innerHTML()).not.toBe(still);
  await dialog.getByRole("button", { name: "Закрыть" }).click();
  await expect(dialog).toHaveCount(0);
});

test("returning to a confirmed workout clears a lost response after navigation", async ({
  page,
}) => {
  await page.goto("/app");
  const start = page.getByRole("main").getByRole("button", { name: "Начать тренировку" });
  await start.click();
  const active = page.getByRole("heading", { name: "Активная тренировка" });
  await expect(active).toBeVisible();
  await page.getByRole("link", { name: "Свернуть" }).click();
  await page.route("**/api/v1/workouts", (route) => route.abort(), { times: 1 });
  await start.click();
  const error = page.getByRole("main").getByRole("alert");
  await expect(error).toContainText("Не удалось начать тренировку");
  await page.goBack();
  await expect(active).toBeVisible();
  await expect(error).toHaveCount(0);
});
