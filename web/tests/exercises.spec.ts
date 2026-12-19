import { expect, test } from "@playwright/test";
import { testAccount, testOptions } from "./auth";

test.use(testOptions);
let account: Awaited<ReturnType<typeof testAccount>>;
test.beforeAll(async ({ browser }) => {
  account = await testAccount(browser);
});
test.beforeEach(async ({ context }) => context.addCookies(account.cookies));

const workout = "/app/workouts/new";
const picker = "/app/exercises?from=workout";
const endpoint = "**/api/v1/exercises";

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
    await page.getByRole("combobox").selectOption("shoulders");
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
    await expect(button(`Уже в тренировке «${name}»`)).toBeDisabled();
    await page.getByRole("searchbox").fill("жим штанги лежа");
    await button("Создать упражнение").click();
    await dialog.getByRole("combobox").selectOption("chest");
    await button("Создать и добавить").click();
    await expect(dialog.getByRole("status")).toContainText("Жим штанги лёжа");
    await dialog.getByRole("button", { name: "Добавить в тренировку" }).click();
    await expect(list.locator("strong")).toHaveText([name, "Жим штанги лёжа"]);
    await open.click();
    await button("Добавить в тренировку «Бег»").click();
    await expect(list.locator("strong")).toHaveText([name, "Жим штанги лёжа", "Бег"]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await button(`Убрать из тренировки «${name}»`).click();
    await expect(list.locator("strong")).toHaveText(["Жим штанги лёжа", "Бег"]);
    await page.reload();
    await expect(page.getByText("Пока нет упражнений")).toBeVisible();
    await page.getByRole("link", { name: "Открыть каталог" }).click();
    await page.getByRole("searchbox").fill(name);
    await button(`Добавить в тренировку «${name}»`).click();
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
  await page.getByRole("radio", { name: "Кардио" }).check();
  await page.getByRole("button", { name: "Создать упражнение" }).click();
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
  await page.getByRole("button", { name: "Добавить в тренировку «Бег»" }).click();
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
  await page.getByRole("link", { name: "Вернуться к тренировке", exact: true }).click();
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
    await page.getByRole("link", { name: "Добавить упражнение" }).click();
    await expect(button(`Уже в тренировке «${name}»`)).toBeDisabled();
    await expect(button(`Изменить упражнение «${name}»`)).toHaveCount(0);
    await expect(button(`Удалить упражнение «${name}»`)).toHaveCount(0);
    await button("Добавить в тренировку «Бег»").click();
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
    await expect(list.locator("small")).toHaveCount(0);

    await openCatalog();
    await button(`Изменить упражнение «${renamed}»`).click();
    await expect(dialog.getByRole("radio", { name: "Кардио" })).toBeChecked();
    await dialog.getByRole("radio", { name: "Силовое" }).check();
    await dialog.getByRole("combobox").selectOption("arms");
    await button("Сохранить").click();
    await expect(dialog).toHaveCount(0);
    await back.click();
    await expect(list).toContainText("Руки");

    await openCatalog();
    const remove = button(`Удалить упражнение «${renamed}»`);
    await remove.click();
    await expect(dialog).toContainText(renamed);
    await expect(button("Отмена")).toBeFocused();
    await button("Отмена").click();
    await expect(remove).toBeFocused();
    await remove.click();
    await button("Удалить").click();
    await expect(dialog).toHaveCount(0);
    await expect(remove).toHaveCount(0);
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

test("retries an edit and reconciles a lost delete response", async ({ page }) => {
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
  await button(`Удалить упражнение «${renamed}»`).click();
  await page.route(endpoint + "/*", (route) => route.fulfill({ status: 404, body: "Not Found" }), {
    times: 1,
  });
  await button("Удалить").click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await button("Отмена").click();
  await button(`Удалить упражнение «${renamed}»`).click();
  const pending = Promise.withResolvers<void>();
  await page.route(
    endpoint + "/*",
    async (route) => {
      await pending.promise;
      expect((await route.fetch()).status()).toBe(204);
      await route.abort();
    },
    { times: 1 },
  );
  await button("Удалить").click();
  await expect(button("Удаляем…")).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  pending.resolve();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await button("Удалить").click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText("Ничего не найдено")).toBeVisible();
});
