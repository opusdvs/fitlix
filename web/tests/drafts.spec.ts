import { expect, test, type Page } from "@playwright/test";
import { testAccount, testOptions } from "./auth";
import { addExercise } from "./picker";

const path = "/app/workouts/new";
const details = "**/workouts/*/details";
const notes = (page: Page) => page.getByLabel("Заметки", { exact: true });
const retry = (page: Page) => page.getByRole("button", { name: "Повторить", exact: true });
const review = (page: Page) => page.getByRole("button", { name: "Сверить изменения" });
const saved = (page: Page) => page.getByText("Изменения сохранены");
const restored = (page: Page) => page.getByText("Тренировка восстановлена", { exact: true });
let account: Awaited<ReturnType<typeof testAccount>>;

function observeWrites(page: Page) {
  const writes: string[] = [];
  page.on("request", (req) => {
    if (req.method() === "PUT") writes.push(req.url());
  });
  return writes;
}

async function pauseRequest(page: Page, pattern: string) {
  const { promise, resolve } = Promise.withResolvers<void>();
  await page.route(pattern, async (route) => {
    await promise;
    await route.continue();
  });
  return resolve;
}

test.use(testOptions);
test.beforeAll(async ({ browser }) => {
  account = await testAccount(browser);
});
test.beforeEach(async ({ page, context }) => {
  await context.addCookies(account.cookies);
  await page.goto("/app");
  const nav = page.getByRole("navigation");
  await nav
    .getByRole("button", { name: /^Начать/ })
    .or(nav.getByRole("link", { name: "Продолжить" }))
    .click();
  await expect(notes(page)).toBeVisible();
});

test("restores before debounce and checks the account before resuming autosave", async ({
  page,
  context,
}) => {
  await page.route(details, (route) => route.abort());
  await notes(page).fill("Перед закрытием");
  await page.close();
  const back = await context.newPage();
  const methods: string[] = [];
  back.on("request", (req) => {
    if (/\/workouts\/(active|\d+\/details)$/.test(req.url())) methods.push(req.method());
  });
  const resumeCheck = await pauseRequest(back, "**/workouts/active");
  const resumeSave = await pauseRequest(back, details);
  try {
    await back.goto(path);
    await expect(back.getByRole("status")).toHaveText("Сверяем изменения с аккаунтом…");
    await expect(notes(back)).toHaveCount(0);
    await expect(restored(back)).toHaveCount(0);
    expect(methods).toEqual(["GET"]);
    resumeCheck();
    await expect(back.getByText("Сохраняем изменения…")).toBeVisible();
    await expect(restored(back)).toBeVisible();
    await expect(back.getByText("Черновик восстановлен. Можно продолжить запись.")).toBeVisible();
  } finally {
    resumeCheck();
    resumeSave();
  }
  await expect(notes(back)).toHaveValue("Перед закрытием");
  await expect(saved(back)).toBeVisible();
  await expect(restored(back)).toBeVisible();
  expect(methods).toEqual(["GET", "PUT"]);
  await back.reload();
  await expect(notes(back)).toHaveValue("Перед закрытием");
  await expect(notes(back)).toBeEnabled();
  await expect(restored(back)).toHaveCount(0);
  expect(methods).toEqual(["GET", "PUT"]);
});

test("keeps the failed draft if the first check fails and recognizes a lost PUT response", async ({
  page,
  context,
}) => {
  await page.route(details, async (route) => {
    expect((await route.fetch()).status()).toBe(200);
    await route.abort();
  });
  await notes(page).fill("Уже в аккаунте");
  await notes(page).blur();
  await expect(retry(page)).toBeVisible();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "Правки сохранены на устройстве",
  );
  await page.close();

  const back = await context.newPage();
  const puts = observeWrites(back);
  await back.route("**/workouts/active", (route) => route.abort(), { times: 1 });
  await back.goto(path);
  await expect(back.getByText("Не удалось сверить черновик с аккаунтом")).toBeVisible();
  await expect(restored(back)).toHaveCount(0);
  await retry(back).click();
  await expect(saved(back)).toBeVisible();
  await expect(notes(back)).toHaveValue("Уже в аккаунте");
  await expect(restored(back)).toBeVisible();
  expect(puts).toEqual([]);
  await notes(back).focus();
  await expect(restored(back)).toBeVisible();
  await notes(back).fill("Ещё одна правка");
  await expect(restored(back)).toHaveCount(0);
});

test("never applies the draft to a different or inactive workout", async ({ page, context }) => {
  await page.route(details, (route) => route.abort());
  await notes(page).fill("Отдельная запись");
  await notes(page).blur();
  await expect(retry(page)).toBeVisible();
  await page.close();
  const back = await context.newPage();
  const writes = observeWrites(back);
  await back.route("**/workouts/active", (route) => route.fulfill({ status: 204 }), { times: 1 });
  await back.goto(path);
  await expect(back.getByText("Тренировка больше не активна")).toBeVisible();
  await expect(restored(back)).toHaveCount(0);
  await expect(notes(back)).toHaveCount(0);
  expect(writes).toEqual([]);
  await back.reload();
  await expect(notes(back)).toHaveValue("Отдельная запись");
  await expect(saved(back)).toBeVisible();
});

test("returns from logout to the workout without taking edits from another tab", async ({
  page,
  context,
}) => {
  await page.route(details, (route) => route.abort());
  await notes(page).fill("Правки в первой вкладке");
  await notes(page).blur();
  await expect(retry(page)).toBeVisible();

  const profile = await context.newPage();
  await profile.goto("/app/profile");
  const requests: string[] = [];
  profile.on("request", (request) => {
    if (request.method() !== "GET" && request.url().includes("/api/v1/"))
      requests.push(request.method());
  });
  const open = profile.getByRole("button", { name: "Выйти из аккаунта" });
  const resume = profile.getByRole("button", { name: "Вернуться к тренировке" });
  const hint = profile.getByText("Несохранённые правки остались в другой вкладке.");
  await open.click();
  await resume.click();
  await expect(profile).toHaveURL(path);
  await expect(hint).toBeVisible();
  await expect(notes(profile)).not.toHaveValue("Правки в первой вкладке");
  await expect(notes(page)).toHaveValue("Правки в первой вкладке");
  expect(requests).toEqual([]);

  await profile.getByRole("link", { name: "Свернуть" }).click();
  await profile.getByRole("link", { name: "Профиль" }).click();
  await page.close();
  await open.click();
  await resume.click();
  await expect(notes(profile)).toHaveValue("Правки в первой вкладке");
  await expect(hint).toHaveCount(0);
  await expect(saved(profile)).toBeVisible();
  expect(requests).toEqual(["PUT"]);
});

test("keeps independent tabs and waits for a version choice across reloads", async ({
  page,
  context,
}) => {
  const second = await context.newPage();
  await second.goto(path);
  for (const [tab, value] of [
    [page, "Утро"],
    [second, "Вечер"],
  ] as const) {
    await tab.route(details, (route) => route.abort());
    await notes(tab).fill(value);
    await notes(tab).blur();
    await expect(retry(tab)).toBeVisible();
  }
  await page.close();
  await second.close();
  const back = await context.newPage();
  const requests = observeWrites(back);
  await back.goto(path);
  await review(back).click();
  const choose = back.getByRole("button", { name: "Выбрать другой черновик" });
  await expect(choose).toBeVisible();
  await expect(restored(back)).toHaveCount(0);
  const first = await notes(back).inputValue();
  const dialog = back.getByRole("dialog");
  await expect(dialog).toContainText("Утро");
  await expect(dialog).toContainText("Вечер");
  await choose.click();
  const other = await notes(back).inputValue();
  expect([first, other].sort()).toEqual(["Вечер", "Утро"]);
  await expect(dialog.locator("dd").first()).toHaveText(other);
  await back.reload();
  await review(back).click();
  await expect(choose).toBeVisible();
  await expect(notes(back)).toHaveValue(other);
  expect(requests).toEqual([]);
  await back.getByRole("button", { name: "Сохранить мои изменения" }).click();
  await expect(saved(back)).toBeVisible();
  await back.reload();
  await expect(notes(back)).toHaveValue(other);
  await expect(choose).toHaveCount(0);
  expect(requests).toHaveLength(1);
});

test("warns when storage is blocked and still saves in the account", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new DOMException("Blocked", "SecurityError");
      },
    });
  });
  await page.reload();
  await page.route(details, (route) => route.abort(), { times: 1 });
  await notes(page).fill("Без хранилища");
  await notes(page).blur();
  await expect(page.getByText(/Не удалось сохранить черновик на устройстве/)).toBeVisible();
  await expect(page.getByText(/Правки сохранены на устройстве/)).toHaveCount(0);
  await page.getByRole("link", { name: "Свернуть" }).click();
  await page.getByRole("link", { name: "Профиль" }).click();
  const logout = page.getByRole("button", { name: "Выйти из аккаунта" });
  await logout.click();
  await page.getByRole("button", { name: "Вернуться к тренировке" }).click();
  await expect(notes(page)).toHaveValue("Без хранилища");
  await expect(page.getByText(/правки остались в другой вкладке/)).toHaveCount(0);
  await retry(page).click();
  await expect(saved(page)).toBeVisible();
  await page.reload();
  await expect(notes(page)).toHaveValue("Без хранилища");
  await page.getByRole("link", { name: "Свернуть" }).click();
  await page.getByRole("link", { name: "Профиль" }).click();
  await logout.click();
  await expect(page.getByRole("dialog").getByRole("button", { name: "Отмена" })).toBeVisible();
});

test("keeps an unresolved remote conflict after a second reopening", async ({
  page,
  context,
  browser,
}) => {
  await page.route(details, (route) => route.abort());
  await notes(page).fill("На устройстве");
  await notes(page).blur();
  await expect(retry(page)).toBeVisible();
  await page.close();
  const remote = await browser.newPage(testOptions);
  try {
    await remote.context().addCookies(account.cookies);
    await remote.goto(path);
    await notes(remote).fill("В аккаунте");
    await notes(remote).blur();
    await expect(saved(remote)).toBeVisible();
  } finally {
    await remote.close();
  }
  const back = await context.newPage();
  const puts = observeWrites(back);
  await back.goto(path);
  const load = back.getByRole("button", { name: "Загрузить из аккаунта" });
  await review(back).click();
  await expect(load).toBeVisible();
  await back.reload();
  await expect(review(back)).toBeVisible();
  await back.getByRole("link", { name: "Свернуть" }).click();
  await back.getByRole("link", { name: "Профиль" }).click();
  await back.getByRole("button", { name: "Выйти из аккаунта" }).click();
  await back.getByRole("button", { name: "Вернуться к тренировке" }).click();
  await expect(notes(back)).toHaveValue("На устройстве");
  await expect(back.locator("dd")).toHaveText(["На устройстве", "В аккаунте"]);
  await review(back).click();
  await expect(back.getByRole("dialog").locator("dd")).toHaveText(["На устройстве", "В аккаунте"]);
  await expect(restored(back)).toHaveCount(0);
  await load.click();
  await expect(notes(back)).toHaveValue("В аккаунте");
  await back.reload();
  await expect(notes(back)).toHaveValue("В аккаунте");
  expect(puts).toEqual([]);
});

test("does not bring the hint back if autosave hits a conflict after recovery", async ({
  page,
  context,
}) => {
  const other = await context.newPage();
  await other.goto(path);
  await expect(notes(other)).toBeEnabled();
  await page.route(details, (route) => route.abort());
  await notes(page).fill("Перед перерывом");
  await page.close();

  const back = await context.newPage();
  const resumeSave = await pauseRequest(back, details);
  try {
    await back.goto(path);
    await expect(restored(back)).toBeVisible();
    await notes(other).fill("Из другой вкладки");
    await notes(other).blur();
    await expect(saved(other)).toBeVisible();
  } finally {
    resumeSave();
  }
  const load = back.getByRole("button", { name: "Загрузить из аккаунта" });
  await review(back).click();
  await expect(load).toBeVisible();
  await expect(restored(back)).toHaveCount(0);
  await load.click();
  await expect(notes(back)).toHaveValue("Из другой вкладки");
  await expect(restored(back)).toHaveCount(0);
});

test("keeps pending changes after expiry and recovers via the picker", async ({
  page,
  context,
}) => {
  await context.clearCookies();
  await page.getByLabel("Название тренировки").fill("Старая сессия");
  await page.getByLabel("Название тренировки").blur();
  await expect(page).toHaveURL("/login");
  await context.addCookies(account.cookies);
  await page.goto("/app/exercises?from=workout");
  await expect(page.getByRole("complementary", { name: "Запись тренировки" })).toContainText(
    "Старая сессия",
  );
  await page.getByRole("link", { name: "Вернуться к записи" }).click();
  await expect(page.getByLabel("Название тренировки")).toHaveValue("Старая сессия");
  await expect(saved(page)).toBeVisible();
  await expect(restored(page)).toBeVisible();
  await page.getByRole("link", { name: "Открыть каталог" }).click();
  await page.getByRole("link", { name: "Вернуться к записи" }).click();
  await expect(notes(page)).toBeEnabled();
  await expect(restored(page)).toHaveCount(0);
});

test("the restored set hint matches the main action on mobile and desktop", async ({
  page,
  context,
}) => {
  await page.getByLabel("Название тренировки").fill("Грудь и кардио");
  await page.getByRole("link", { name: "Открыть каталог" }).click();
  await addExercise(page, "Жим штанги лёжа");
  for (const [index, kg] of ["60", "70", "80"].entries()) {
    await page.getByRole("button", { name: /Добавить подход/ }).click();
    const weight = page.getByLabel(/Вес, кг, подход/).nth(index);
    await expect(weight).toBeFocused();
    await weight.fill(kg);
    if (index < 2) {
      await page
        .getByLabel(/Повторения, подход/)
        .nth(index)
        .fill("12");
      await page.getByRole("checkbox").nth(index).check();
    }
  }
  await page.getByLabel(/Вес, кг, подход 3/).blur();
  await expect(saved(page)).toBeVisible();
  await page.route("**/workouts/*/exercises", (route) => route.abort());
  await page.getByLabel(/Повторения, подход 3/).fill("10");
  await page.close();

  const back = await context.newPage();
  await back.setViewportSize({ width: 390, height: 844 });
  await back.goto(path);
  const hint = back.getByRole("status").filter({ hasText: "Тренировка восстановлена" });
  const mark = back.getByRole("button", { name: "Отметить подход 3" });
  await expect(hint).toContainText("Два подхода уже записаны. Продолжайте с третьего.");
  await expect(back.getByRole("progressbar")).toContainText("2 / 3");
  await expect(saved(back)).toBeVisible();
  await back.evaluate(() => document.fonts.ready);
  for (const width of [390, 1440]) {
    await back.setViewportSize({ width, height: 844 });
    await expect(hint).toBeInViewport({ ratio: 1 });
    await expect(mark).toBeInViewport({ ratio: 1 });
    const card = (await hint.boundingBox())!;
    const action = (await mark.boundingBox())!;
    const list = (await back.getByRole("list", { name: "Упражнения" }).boundingBox())!;
    expect(card.y + card.height).toBeLessThan(list.y);
    expect(card.width).toBe(list.width);
    if (width === 390) {
      expect(card).toMatchObject({ x: 16, width: 358, height: 94 });
      const status = (await saved(back).boundingBox())!;
      expect(card.y - status.y - status.height).toBe(12);
      expect(list.y - card.y - card.height).toBe(12);
    } else {
      expect(card.x + card.width).toBeLessThan(action.x);
    }
  }
  await expect(back.getByLabel("Название тренировки")).toHaveValue("Грудь и кардио");
  await expect(back.getByRole("button", { name: "Отменить тренировку" })).toBeVisible();
  await expect(hint).toBeVisible();
  await mark.click();
  await expect(hint).toHaveCount(0);
  await expect(back.getByRole("checkbox").last()).toBeChecked();
  await back.getByRole("button", { name: /^Действия упражнения/ }).click();
  await back.getByRole("button", { name: /Убрать из тренировки/ }).click();
  await back.getByRole("dialog").getByRole("button", { name: "Удалить" }).click();
  await expect(saved(back)).toBeVisible();
});

test("recovers mixed results while the first save is in flight without duplicating sets", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("link", { name: "Открыть каталог" }).click();
  await addExercise(page, "Бег");
  await page.getByRole("link", { name: "Добавить упражнение" }).click();
  await addExercise(page, "Жим штанги лёжа");
  await expect(saved(page)).toBeVisible();

  const pending = Promise.withResolvers<void>();
  const accepted = Promise.withResolvers<void>();
  await page.route("**/workouts/*/exercises", async (route) => {
    const response = await route.fetch();
    expect(response.status()).toBe(200);
    accepted.resolve();
    await pending.promise;
    await route.abort();
  });
  try {
    await page.getByRole("button", { name: /Добавить подход/ }).click();
    await accepted.promise;
    await page.getByLabel(/Повторения, подход 1/).fill("8");
    await page.getByRole("checkbox").check();
    await page.getByLabel(/Время, мин, «Бег»/).fill("20");
    await page.getByRole("button", { name: "Отметить бег выполненным" }).click();
    await page.getByLabel(/Дистанция, км, «Бег»/).fill("3,");
    await page.close();
  } finally {
    pending.resolve();
  }
  const back = await context.newPage();
  const writes = observeWrites(back);
  await back.goto(path);
  const distance = back.getByLabel(/Дистанция, км, «Бег»/);
  await expect(distance).toHaveValue("3,");
  await expect(back.getByLabel(/Повторения, подход 1/)).toHaveValue("8");
  await expect(back.getByRole("checkbox")).toBeChecked();
  await expect(back.getByRole("button", { name: /Снять отметку выполнения «Бег»/ })).toBeVisible();
  await expect.poll(() => writes.length).toBe(1);
  await expect(back.getByText("Все подходы и кардиоупражнения отмечены.")).toBeVisible();
  await distance.fill("3,5");
  await expect(restored(back)).toHaveCount(0);
  await distance.blur();
  await expect(saved(back)).toBeVisible();
  await back.reload();
  await expect(distance).toHaveValue("3,5");
  await expect(back.getByRole("checkbox")).toHaveCount(1);
  await expect(back.getByRole("progressbar")).toContainText("1 / 1");
  expect(writes).toHaveLength(2);
});
