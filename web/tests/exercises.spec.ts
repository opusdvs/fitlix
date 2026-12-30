import { expect, test, type Page } from "@playwright/test";
import { testAccount, testOptions } from "./auth";
import { addExercise, chooseGroup, editFilters } from "./picker";

test.use(testOptions);
let account: Awaited<ReturnType<typeof testAccount>>;
test.beforeAll(async ({ browser }) => {
  account = await testAccount(browser);
});
test.beforeEach(async ({ context }) => context.addCookies(account.cookies));

const workout = "/app/workouts/new";
const picker = "/app/exercises?from=workout";
const endpoint = "**/api/v1/exercises";

test("keeps a search entered before the catalog scripts load", async ({ page }) => {
  const scripts = Promise.withResolvers<void>();
  await page.route("**/_next/static/**/*.js*", async (route) => {
    await scripts.promise;
    await route.continue();
  });
  await page.goto(picker, { waitUntil: "commit" });
  const search = page.getByRole("searchbox");
  try {
    await expect(search).toBeEditable();
    await search.fill("жим");
  } finally {
    scripts.resolve();
  }
  await page.waitForLoadState("load");
  await expect(page.getByRole("button", { name: "Сбросить", exact: true })).toBeVisible();
  await expect(search).toHaveValue("жим");
  await expect(page.getByRole("button", { name: "Выбрать упражнение «Бег»" })).toHaveCount(0);
});

async function expectResetAboveSelection(page: Page) {
  const reset = page.getByRole("button", { name: "Сбросить фильтры" });
  const action = (await reset.boundingBox())!;
  const selection = (await page.getByRole("complementary").boundingBox())!;
  expect(action.y + action.height).toBeLessThanOrEqual(selection.y);
}

test("keeps the empty result action above the selection with four filters", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(picker);
  await page.getByRole("searchbox").fill("жим");
  await editFilters(page, () => chooseGroup(page, "Ноги"));
  await page.getByRole("button", { name: "Выбрать упражнение «Жим ногами»" }).click();
  await editFilters(page, async () => {
    await page.getByRole("checkbox", { name: "Только мои" }).check();
    await page.getByRole("checkbox", { name: "Избранное" }).check();
  });
  const reset = page.getByRole("button", { name: "Сбросить фильтры" });
  await expectResetAboveSelection(page);
  await reset.click();
  await expect(page.getByRole("button", { name: "Фильтры 0" })).toBeVisible();
  await expect(page.getByText("Выбрано 1")).toBeVisible();
});

for (const width of [320, 1440]) {
  for (const plan of [false, true]) {
    const target = plan ? "план" : "тренировку";
    test(`keeps selection after clearing empty results at ${width}px — ${target}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: width === 320 ? 568 : 900 });
      if (plan) {
        await page.goto("/app/workouts/plans/new?date=2097-06-11");
        await page.getByRole("button", { name: "Добавить упражнение" }).click();
      } else {
        await page.goto(picker);
      }
      const choose = (name: string) =>
        page.getByRole("button", { name: `Выбрать упражнение «${name}»` });
      const search = page.getByRole("searchbox");
      await search.fill("жим");
      await editFilters(page, () => chooseGroup(page, "Ноги"));
      await choose("Жим ногами").click();
      await page.getByRole("radio", { name: "Кардио" }).check();
      await expect(search).toHaveValue("жим");
      await expect(page.getByRole("button", { name: "Снять фильтр «Ноги»" })).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Снять фильтр «Кардио»" })).toBeVisible();
      await expect(page.getByText("Выбрано 1")).toBeVisible();
      const empty = page.locator("section").filter({ hasText: "Ничего не найдено" });
      await expect(empty).toContainText("В кардио нет упражнений по запросу «жим».");
      const reset = empty.getByRole("button", { name: "Сбросить фильтры" });
      if (width === 320) await expectResetAboveSelection(page);
      await reset.click();
      await expect(search).toHaveValue("");
      await expect(page.getByRole("radio", { name: "Все", exact: true })).toBeChecked();
      await expect(choose("Жим ногами")).toHaveAttribute("aria-pressed", "true");
      await choose("Бег").click();
      await page.getByRole("button", { name: `Добавить в ${target}`, exact: true }).click();
      const list = page.getByRole("list", { name: "Упражнения" });
      await expect(plan ? list.getByRole("heading") : list.locator("strong")).toHaveText([
        "Жим ногами",
        "Бег",
      ]);
    });
  }

  test(`removes applied conditions without clearing the search at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 720 });
    await page.goto("/app/exercises");
    const search = page.getByRole("searchbox");
    const applied = page.getByRole("group", { name: "Применённые условия" });
    const remove = (name: string) =>
      applied.getByRole("button", { name: `Снять фильтр «${name}»` });
    await search.fill("жим");
    await editFilters(page, async () => {
      await chooseGroup(page, "Ноги");
      await page.getByRole("checkbox", { name: "Только мои" }).check();
      await page.getByRole("checkbox", { name: "Избранное" }).check();
    });
    await expect(applied.getByRole("button", { name: /^Снять фильтр/ })).toHaveCount(4);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await remove("Избранное").click();
    await remove("Только мои").click();
    await expect(page.getByRole("listitem").locator("strong")).toHaveText(["Жим ногами"]);
    await remove("Ноги").press("Enter");
    await expect(page.getByRole("radio", { name: "Силовые" })).toBeChecked();
    await expect(remove("Ноги")).toHaveCount(0);
    await expect(page.getByText("Жим штанги лёжа", { exact: true })).toBeVisible();
    await editFilters(page, () => chooseGroup(page, "Ноги"));
    await remove("Силовые").click();
    await expect(page.getByRole("radio", { name: "Все", exact: true })).toBeChecked();
    await expect(applied.getByRole("button", { name: /^Снять фильтр/ })).toHaveCount(0);
    await expect(search).toHaveValue("жим");
    if (width === 320) await expect(page.getByRole("button", { name: "Фильтры 0" })).toBeVisible();
  });
}

for (const [width, path] of [
  [320, "/app/exercises"],
  [390, picker],
  [1024, picker],
  [1440, "/app/exercises"],
] as const) {
  test(`positions catalog actions and filter groups at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 568 });
    await page.goto(path);
    const heading = page.getByRole("heading", { name: "Упражнения", level: 1 });
    const create = page.getByRole("button", { name: "Создать упражнение" });
    await expect(create).toBeVisible();
    const title = (await heading.boundingBox())!;
    const action = (await create.boundingBox())!;
    expect(action.x).toBeGreaterThan(title.x + title.width);
    expect(action.y + action.height / 2).toBeCloseTo(title.y + title.height / 2, 0);
    const mobile = width < 1024;
    if (mobile) {
      const profile = page.locator("header").getByRole("link", { name: "Профиль" });
      if (path === picker) await expect(profile).toBeHidden();
      else await expect(profile).toBeVisible();
      await page.getByRole("button", { name: /^Фильтры/ }).click();
    }
    const panel = mobile ? page.getByRole("dialog", { name: "Фильтры" }) : page.getByRole("main");
    const mine = panel.getByRole("checkbox", { name: "Только мои" });
    const favorites = panel.getByRole("checkbox", { name: "Избранное" });
    await expect(mine).toBeVisible();
    const left = (await mine.boundingBox())!;
    const right = (await favorites.boundingBox())!;
    expect(left.y).toBe(right.y);
    expect(right.x).toBeGreaterThan(left.x + left.width);
    if (mobile) {
      const groups = panel.getByRole("radiogroup", { name: "Группа мышц" });
      await expect(groups.getByRole("radio")).toHaveCount(8);
      await expect(groups.getByRole("radio", { name: "Все группы" })).toBeChecked();
      const legs = groups.getByRole("radio", { name: "Ноги" });
      await legs.check();
      await mine.check();
      await favorites.check();
      await expect(legs).toBeChecked();
      await expect(panel.getByRole("button", { name: "Применить" })).toBeInViewport();
      await panel.getByRole("button", { name: "Отмена" }).click();
      await expect(page.getByRole("button", { name: "Фильтры 0" })).toBeVisible();
    } else {
      const group = (await panel.getByRole("combobox", { name: "Группа мышц" }).boundingBox())!;
      expect(group.x + group.width).toBeLessThan(left.x);
      expect(left.y + left.height / 2).toBeCloseTo(group.y + group.height / 2, 0);
      await page.getByRole("searchbox").fill("жим");
      await expect(page.getByRole("button", { name: "Сбросить" })).toBeVisible();
      expect((await mine.boundingBox())!.x).toBe(left.x);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
}

test("keeps personal and shared favorites across views without changing the workout selection", async ({
  page,
}) => {
  const personal = "Бег на стадионе";
  const star = (name: string) =>
    page.getByRole("button", { name: `Избранное: ${name}`, exact: true });
  const favorites = page.getByRole("checkbox", { name: "Избранное" });
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/app/exercises");
  await editFilters(page, () => favorites.check());
  await expect(page.getByRole("button", { name: "Фильтры 1" })).toBeVisible();
  await expect(page.getByText("В избранном пока пусто")).toBeVisible();
  await page.getByRole("button", { name: "Показать все упражнения" }).click();
  await page.route("**/api/v1/exercises/*/favorite", (route) => route.fulfill({ status: 503 }), {
    times: 1,
  });
  await star("Бег").click();
  await expect(page.getByText(/Не удалось сохранить отметку/)).toBeVisible();
  await expect(star("Бег")).toHaveAttribute("aria-pressed", "false");
  await star("Бег").click();
  await expect(star("Бег")).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Создать упражнение" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Название").fill(personal);
  await dialog.getByRole("radio", { name: "Кардио" }).check();
  await dialog.getByRole("button", { name: "Создать", exact: true }).click();
  await star(personal).click();
  await expect(star(personal)).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(picker);
  await favorites.check();
  const names = page.getByRole("list", { name: "Кардио" }).locator("strong");
  await expect(names).toHaveText(["Бег", personal]);
  await page.getByRole("button", { name: `Выбрать упражнение «${personal}»` }).click();
  await page.getByRole("checkbox", { name: "Только мои" }).check();
  await expect(names).toHaveText([personal]);
  await star(personal).click();
  await expect(page.getByText("Ничего не найдено")).toBeVisible();
  await expect(page.getByText("Выбрано 1")).toBeVisible();
  await page.getByRole("button", { name: "Сбросить фильтры", exact: true }).click();
  await expect(star(personal)).toHaveAttribute("aria-pressed", "false");
  await page.goto("/app/exercises");
  await favorites.check();
  await expect(names).toHaveText(["Бег"]);
  await star("Бег").click();
  await expect(page.getByText("В избранном пока пусто")).toBeVisible();
  await page.reload();
  await expect(star("Бег")).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByRole("link", { name: "История упражнения «Бег»" })).toBeVisible();
});

test("a refreshed catalog picks up a newer favorite change from another device", async ({
  page,
  context,
}) => {
  const running = { name: "Избранное: Бег", exact: true };
  await page.goto("/app/exercises");
  const star = page.getByRole("button", running);
  await star.click();
  await expect(star).toHaveAttribute("aria-pressed", "true");

  const other = await context.newPage();
  await other.goto("/app/exercises");
  const otherStar = other.getByRole("button", running);
  await expect(otherStar).toHaveAttribute("aria-pressed", "true");
  await otherStar.click();
  await expect(otherStar).toHaveAttribute("aria-pressed", "false");

  const squat = page.getByRole("button", { name: "Избранное: Приседания", exact: true });
  await squat.click();
  await expect(squat).toHaveAttribute("aria-pressed", "true");
  await expect(star).toHaveAttribute("aria-pressed", "false");
  await squat.click();
  await expect(squat).toHaveAttribute("aria-pressed", "false");
});

for (const width of [320, 390, 1440]) {
  test(`adds a selection across filters in order with one confirmation at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: width === 320 ? 568 : width === 390 ? 844 : 900 });
    await page.goto(picker);
    const select = (name: string) =>
      page.getByRole("button", { name: `Выбрать упражнение «${name}»` });
    const confirm = page.getByRole("button", { name: "Добавить в тренировку", exact: true });
    const search = page.getByRole("searchbox");
    const card = page.getByRole("complementary", { name: "Запись тренировки" });
    await expect(page.getByRole("button", { name: "Создать упражнение" })).toBeInViewport();
    const heading = page.getByRole("heading", { name: "Упражнения", level: 1 });
    expect(
      await heading.evaluate(
        (el) => el.getBoundingClientRect().height <= parseFloat(getComputedStyle(el).lineHeight),
      ),
    ).toBe(true);
    await expect(confirm).toBeDisabled();
    if (width >= 1024) {
      await expect(card).toContainText("Новая тренировка");
      await expect(page.getByRole("link", { name: "Вернуться к записи" })).toBeVisible();
    }

    await select("Бег").click();
    await page.getByRole("link", { name: "Закрыть и вернуться к тренировке" }).click();
    await expect(page.getByText("Пока нет упражнений")).toBeVisible();
    await page.getByRole("link", { name: "Открыть каталог" }).click();
    await expect(confirm).toBeDisabled();
    await select("Приседания").press("Enter");
    await search.fill("жим штанги");
    await select("Жим штанги лёжа").click();
    await page.getByRole("radio", { name: "Кардио" }).check();
    await expect(page.getByText("Ничего не найдено")).toBeVisible();
    await expect(card).toContainText("Выбрано 2");
    await page.getByRole("button", { name: "Сбросить" }).click();
    await expect(select("Приседания")).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("radio", { name: "Кардио" }).check();
    await select("Бег").click();
    await expect(card).toContainText("Выбрано 3");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await card.getByRole("button", { name: "Убрать «Жим штанги лёжа» из выбора" }).click();
    await expect(card).toContainText("Выбрано 2");
    await expect(confirm).toBeInViewport();
    await confirm.dblclick();
    await expect(page).toHaveURL(workout);
    const list = page.getByRole("list", { name: "Упражнения" });
    await expect(list.locator("strong")).toHaveText(["Приседания", "Бег"]);
    await page.getByRole("link", { name: "Добавить упражнение" }).click();
    await select("Приседания").click();
    await select("Бег").click();
    await select("Приседания").click();
    await expect(select("Приседания")).toHaveAttribute("aria-pressed", "false");
    await select("Приседания").click();
    await confirm.click();
    await expect(list.locator("strong")).toHaveText(["Приседания", "Бег", "Бег", "Приседания"]);
  });
}

test("locks the picker while returning to the workout", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 19, 0, 5));
  await page.goto(picker);
  const card = page.getByRole("complementary", { name: "Запись тренировки" });
  await expect(card.locator("time")).toHaveAttribute("datetime", "2026-12-19");
  await page.getByRole("button", { name: "Выбрать упражнение «Бег»" }).click();
  const delivery = Promise.withResolvers<void>();
  await page.route(
    (url) => url.pathname === workout,
    async (route) => {
      await delivery.promise;
      await route.continue();
    },
  );
  try {
    await card.getByRole("button", { name: "Добавить в тренировку" }).click();
    // The router may already have replaced the picker with the loading screen.
    await expect(card.getByRole("button", { disabled: false })).toHaveCount(0);
  } finally {
    delivery.resolve();
  }
  await expect(page).toHaveURL(workout);
  await expect(page.getByRole("list", { name: "Упражнения" }).locator("strong")).toHaveText([
    "Бег",
  ]);
});

for (const width of [320, 1440]) {
  test(`creates, selects and removes exercises during a workout at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 900 });
    const name = `Жим Арнольда ${width}`;
    const dialog = page.getByRole("dialog");
    const list = page.getByRole("list", { name: "Упражнения" });
    const button = (label: string) => page.getByRole("button", { name: label, exact: true });
    const open = page.getByRole("link", { name: "Добавить упражнение" });
    await page.goto(workout);
    await page.getByRole("link", { name: "Открыть каталог" }).click();
    await expect(page).toHaveURL(picker);
    await page.getByRole("searchbox").fill(name);
    await editFilters(page, () => chooseGroup(page, "Плечи"));
    await expect(page.getByText("Ничего не найдено")).toBeVisible();
    await button("Создать упражнение").click();
    await expect(dialog.getByLabel("Название")).toHaveValue(name);
    await expect(dialog.getByRole("combobox")).toHaveValue("shoulders");
    await expect(dialog.getByLabel("Название")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(button("Создать упражнение")).toBeFocused();
    await button("Создать упражнение").click();
    await dialog.getByLabel("Название").fill("я".repeat(101));
    await expect(button("Создать и добавить")).toBeDisabled();
    await dialog.getByLabel("Название").fill(name);
    await button("Создать и добавить").click();
    await expect(page).toHaveURL(workout);
    await expect(list.locator("strong")).toHaveText([name]);
    await expect(list).toContainText("Плечи");
    await expect(list).toContainText("Личное");
    await open.click();
    await expect(button(`Выбрать упражнение «${name}»`)).toBeEnabled();
    await expect(page.getByText("В тренировке ×1")).toBeVisible();
    await page.getByRole("searchbox").fill("жим штанги лежа");
    await button("Создать упражнение").click();
    await dialog.getByRole("combobox").selectOption("chest");
    await button("Создать и добавить").click();
    await expect(dialog.getByRole("status")).toContainText("Жим штанги лёжа");
    await dialog.getByRole("button", { name: "Добавить в тренировку" }).click();
    await expect(list.locator("strong")).toHaveText([name, "Жим штанги лёжа"]);
    await open.click();
    await addExercise(page, "Бег");
    await expect(list.locator("strong")).toHaveText([name, "Жим штанги лёжа", "Бег"]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await button(`Убрать из тренировки «${name}»`).click();
    await expect(list.locator("strong")).toHaveText(["Жим штанги лёжа", "Бег"]);
    await page.reload();
    await expect(page.getByText("Пока нет упражнений")).toBeVisible();
    await page.getByRole("link", { name: "Открыть каталог" }).click();
    await page.getByRole("searchbox").fill("жим");
    await editFilters(page, () => page.getByRole("checkbox", { name: "Только мои" }).check());
    await expect(button("Выбрать упражнение «Жим штанги лёжа»")).toHaveCount(0);
    await editFilters(page, () => chooseGroup(page, "Плечи"));
    await expect(page.getByRole("searchbox")).toHaveValue("жим");
    await addExercise(page, name);
    await expect(list.locator("strong")).toHaveText([name]);
    await button(`Убрать из тренировки «${name}»`).click();
    await expect(page.getByText("Пока нет упражнений")).toBeVisible();
  });
}

test("creates cardio from the sidebar and recovers a lost response without a duplicate", async ({
  page,
}) => {
  const name = "Плавание с ластами";
  await page.goto("/app");
  await page.getByRole("navigation").getByRole("link", { name: "Упражнения" }).click();
  const create = page.getByRole("button", { name: "Создать упражнение" });
  await expect(create).toBeVisible();
  await page.getByRole("radio", { name: "Кардио" }).check();
  await create.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("radio", { name: "Кардио" })).toBeChecked();
  await expect(dialog.getByRole("combobox")).toHaveCount(0);
  await dialog.getByLabel("Название").fill(name);
  await page.route(
    endpoint,
    async (route) => {
      const response = await route.fetch();
      expect(response.status()).toBe(201);
      await route.abort();
    },
    { times: 1 },
  );
  await dialog.getByRole("button", { name: "Создать", exact: true }).click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await expect(dialog.getByLabel("Название")).toHaveValue(name);
  await dialog.getByRole("button", { name: "Повторить сохранение" }).click();
  await expect(dialog.getByRole("status")).toContainText(name);
  await dialog.getByRole("button", { name: "Показать в каталоге" }).click();
  await expect(page).toHaveURL("/app/exercises");
  await expect(page.getByRole("listitem")).toHaveCount(1);
  await expect(page.getByRole("listitem")).toContainText("Личное");
  await page.reload();
  await expect(page.getByText(name, { exact: true })).toHaveCount(1);
  await page.getByRole("link", { name: "Вернуться к тренировке", exact: true }).click();
  await expect(page.getByText("Пока нет упражнений")).toBeVisible();
});

test("shows a newly created exercise in the standalone catalog", async ({ page }) => {
  await page.goto("/app/exercises");
  await page.getByRole("button", { name: "Создать упражнение" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Название").fill("  Велопрогулка   в парке ");
  await dialog.getByRole("radio", { name: "Кардио" }).check();
  await dialog.getByRole("button", { name: "Создать", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("searchbox")).toHaveValue("Велопрогулка в парке");
  await expect(page.getByRole("listitem")).toHaveCount(1);
  await expect(page.getByRole("list", { name: "Кардио" })).toContainText("Велопрогулка в парке");
  await expect(page).toHaveURL("/app/exercises");
});

test("keeps a workout and its form intact on a rejected save and disables repeat submits", async ({
  page,
}) => {
  await page.goto(picker);
  await addExercise(page, "Бег");
  await page.getByRole("link", { name: "Добавить упражнение" }).click();
  await page.getByRole("button", { name: "Создать упражнение" }).click();
  const dialog = page.getByRole("dialog");
  const submit = dialog.getByRole("button", { name: "Создать и добавить" });
  await dialog.getByLabel("Название").fill("Жим в тренажёре");
  await expect(submit).toBeDisabled();
  await dialog.getByRole("combobox").selectOption("chest");
  const pending = Promise.withResolvers<void>();
  let attempts = 0;
  await page.route(endpoint, async (route) => {
    attempts++;
    await pending.promise;
    await route.fulfill({ status: 403 });
  });
  await submit.click();
  await expect(dialog.getByRole("button", { name: "Сохраняем…" })).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  pending.resolve();
  await expect(dialog.getByRole("alert")).toContainText("Обновите страницу");
  await expect(dialog.getByLabel("Название")).toHaveValue("Жим в тренажёре");
  await expect(dialog.getByRole("combobox")).toHaveValue("chest");
  await dialog.getByRole("button", { name: "Отмена" }).click();
  await page.getByRole("link", { name: "Вернуться к записи", exact: true }).click();
  await expect(page.getByRole("list", { name: "Упражнения" }).locator("strong")).toHaveText([
    "Бег",
  ]);
  expect(attempts).toBe(1);
});

for (const width of [320, 1440]) {
  test(`manages personal exercises from the menu and updates the workout at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 900 });
    const name = `Тяга в наклоне ${width}`;
    const renamed = `Гребля на воде ${width}`;
    const dialog = page.getByRole("dialog");
    const button = (label: string) => page.getByRole("button", { name: label, exact: true });
    const list = page.getByRole("list", { name: "Упражнения" });
    const back = page.getByRole("link", { name: "Вернуться к тренировке", exact: true });
    const openCatalog = async () => {
      await page.getByRole("link", { name: "Свернуть" }).click();
      await page.getByRole("link", { name: "Упражнения", exact: true }).click();
      await expect(page).toHaveURL("/app/exercises");
    };

    await page.goto(picker);
    await button("Создать упражнение").click();
    await dialog.getByLabel("Название").fill(name);
    await dialog.getByRole("combobox").selectOption("back");
    await button("Создать и добавить").click();
    await expect(list.locator("strong")).toHaveText([name]);
    const addSet = list.getByRole("button", { name: /Добавить подход/ });
    const reps = list.getByLabel(/Повторения, подход 1/);
    await addSet.click();
    await reps.fill("12");
    await page.getByRole("link", { name: "Добавить упражнение" }).click();
    await expect(button(`Выбрать упражнение «${name}»`)).toBeEnabled();
    await expect(page.getByText("В тренировке ×1")).toBeVisible();
    await expect(button(`Изменить упражнение «${name}»`)).toHaveCount(0);
    await expect(button(`Удалить упражнение «${name}»`)).toHaveCount(0);
    await addExercise(page, "Бег");
    await expect(list.locator("strong")).toHaveText([name, "Бег"]);

    await openCatalog();
    await expect(button("Изменить упражнение «Бег»")).toHaveCount(0);
    await expect(button("Удалить упражнение «Бег»")).toHaveCount(0);
    await page.getByRole("searchbox").fill(name);
    await button(`Изменить упражнение «${name}»`).click();
    await expect(dialog.getByLabel("Название")).toHaveValue(name);
    await expect(dialog.getByRole("combobox")).toHaveValue("back");
    await dialog.getByLabel("Название").fill("Жим штанги лежа");
    await button("Сохранить").click();
    await expect(dialog.getByText(/уже есть/)).toBeVisible();
    await expect(button("Сохранить")).toBeDisabled();
    await dialog.getByLabel("Название").fill(renamed);
    await dialog.getByRole("radio", { name: "Кардио" }).check();
    await expect(dialog).toContainText(/подход/i);
    await expect(dialog.getByRole("combobox")).toHaveCount(0);
    await dialog.getByRole("radio", { name: "Силовое" }).check();
    await expect(dialog.getByRole("combobox")).toHaveValue("");
    await expect(button("Сохранить")).toBeDisabled();
    await dialog.getByRole("radio", { name: "Кардио" }).check();
    await button("Сохранить").click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole("list", { name: "Кардио" }).locator("strong")).toHaveText([
      renamed,
    ]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await back.click();
    await expect(list.locator("strong")).toHaveText([renamed, "Бег"]);
    await expect(addSet).toHaveCount(0);
    await expect(list.locator("small")).toHaveCount(0);
    const time = list.getByLabel(`Время, мин, «${renamed}», позиция 1`);
    await time.fill("25");
    await expect(list.locator("strong").first()).toBeVisible();
    expect(
      await list
        .locator("strong")
        .first()
        .evaluate(
          (element) => element.clientHeight / parseFloat(getComputedStyle(element).lineHeight),
        ),
    ).toBeLessThanOrEqual(2);

    await openCatalog();
    await button(`Изменить упражнение «${renamed}»`).click();
    await expect(dialog.getByRole("radio", { name: "Кардио" })).toBeChecked();
    await dialog.getByRole("radio", { name: "Силовое" }).check();
    await expect(dialog).toContainText("будут удалены время, дистанция и отметки выполнения");
    await dialog.getByRole("combobox").selectOption("arms");
    await button("Сохранить").click();
    await expect(dialog).toHaveCount(0);
    await back.click();
    await expect(list).toContainText("Руки");
    await expect(time).toHaveCount(0);
    await expect(reps).toHaveCount(0);
    await addSet.click();
    await reps.fill("6");

    await openCatalog();
    const edit = button(`Изменить упражнение «${renamed}»`);
    await expect(button(`Удалить упражнение «${renamed}»`)).toHaveCount(0);
    await editFilters(page, () => page.getByRole("checkbox", { name: "Только мои" }).check());
    await page.getByRole("searchbox").fill(renamed);
    await edit.click();
    await dialog.getByLabel("Название").fill("Несохранённое название");
    const archive = button("Архивировать");
    const confirm = page.getByRole("dialog", { name: "Архивировать упражнение?" });
    const cancel = confirm.getByRole("button", { name: "Оставить в каталоге" });
    let requests = 0;
    page.on("request", (request) => {
      if (request.url().endsWith("/archive")) requests++;
    });
    await archive.click();
    await expect(confirm).toContainText(
      `«${renamed}» исчезнет из каталога. Выполненные подходы останутся в истории тренировок.`,
    );
    await expect(cancel).toBeFocused();
    await cancel.click();
    await expect(archive).toBeFocused();
    await expect(dialog.getByLabel("Название")).toHaveValue("Несохранённое название");
    await archive.click();
    await page.keyboard.press("Escape");
    await expect(archive).toBeFocused();
    await button("Отмена").click();
    await expect(edit).toBeVisible();
    expect(requests).toBe(0);
    await edit.click();
    await archive.click();
    await confirm.getByRole("button", { name: "Архивировать" }).click();
    await expect(dialog).toHaveCount(0);
    expect(requests).toBe(1);
    await expect(edit).toHaveCount(0);
    await expect(page.getByRole("searchbox")).toHaveValue(renamed);
    await editFilters(page, () =>
      expect(page.getByRole("checkbox", { name: "Только мои" })).toBeChecked(),
    );
    await expect(page.getByText("Ничего не найдено")).toBeVisible();
    await back.click();
    await expect(list.locator("strong")).toHaveText(["Бег"]);
    await page.getByRole("link", { name: "Добавить упражнение" }).click();
    await page.getByRole("searchbox").fill(renamed);
    await expect(page.getByText("Ничего не найдено")).toBeVisible();
    await button("Создать упражнение").click();
    await dialog.getByRole("radio", { name: "Кардио" }).check();
    await button("Создать и добавить").click();
    await expect(list.locator("strong")).toHaveText(["Бег", renamed]);
  });
}

test("retries an edit and reconciles a lost archive response", async ({ page }) => {
  const name = "Ходьба в гору";
  const renamed = "Ходьба по лесу";
  const dialog = page.getByRole("dialog");
  const button = (label: string) => page.getByRole("button", { name: label, exact: true });
  await page.goto("/app/exercises");
  await button("Создать упражнение").click();
  await dialog.getByLabel("Название").fill(name);
  await dialog.getByRole("radio", { name: "Кардио" }).check();
  await button("Создать").click();
  await button(`Изменить упражнение «${name}»`).click();
  await dialog.getByLabel("Название").fill(renamed);
  await page.route(endpoint + "/*", (route) => route.abort(), { times: 1 });
  await button("Сохранить").click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await expect(dialog.getByLabel("Название")).toHaveValue(renamed);
  await button("Повторить сохранение").click();
  await button(`Изменить упражнение «${renamed}»`).click();
  const confirm = page.getByRole("dialog", { name: "Архивировать упражнение?" });
  const archive = confirm.getByRole("button", { name: "Архивировать" });
  await button("Архивировать").click();
  await page.route(
    endpoint + "/*/archive",
    (route) => route.fulfill({ status: 404, json: { code: "exercise_not_found" } }),
    { times: 1 },
  );
  await archive.click();
  await expect(confirm.getByRole("alert")).toBeVisible();
  await button("Оставить в каталоге").click();
  await button("Архивировать").click();
  const pending = Promise.withResolvers<void>();
  await page.route(
    endpoint + "/*/archive",
    async (route) => {
      await pending.promise;
      expect((await route.fetch()).status()).toBe(204);
      await route.abort();
    },
    { times: 1 },
  );
  await archive.click();
  await expect(button("Архивируем…")).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(confirm).toBeVisible();
  pending.resolve();
  await expect(confirm.getByRole("alert")).toBeVisible();
  await archive.click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText("Ничего не найдено")).toBeVisible();
});

test.describe("touch workout selection", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  test("moves a block by its handle without starting a workout", async ({ page, context }) => {
    await page.goto(picker);
    await page.getByRole("button", { name: "Выбрать упражнение «Бег»" }).tap();
    await page.getByRole("button", { name: "Добавить в тренировку", exact: true }).tap();
    await page.getByRole("link", { name: "Добавить упражнение" }).tap();
    await page.getByRole("button", { name: "Выбрать упражнение «Приседания»" }).tap();
    await page.getByRole("button", { name: "Добавить в тренировку", exact: true }).tap();
    const list = page.getByRole("list", { name: "Упражнения" });
    await expect(list.locator("strong")).toHaveText(["Бег", "Приседания"]);
    const handles = list.getByRole("button", { name: /Изменить порядок/ });
    const first = (await handles.first().boundingBox())!;
    const last = (await handles.last().boundingBox())!;
    const screen = await context.newCDPSession(page);
    const x = first.x + 20;
    await screen.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x, y: first.y + 20 }],
    });
    await screen.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x, y: last.y + 32 }],
    });
    await screen.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect(list.locator("strong")).toHaveText(["Приседания", "Бег"]);
    await page.reload();
    await expect(page.getByText("Пока нет упражнений")).toBeVisible();
  });
});
