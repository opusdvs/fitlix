import { expect, test, type Locator, type Page } from "@playwright/test";
import { chooseGroup, editFilters } from "./picker";

async function addToPlan(page: Page, exercise: string) {
  await page.getByRole("button", { name: /Добавить упражнение|Добавить ещё/ }).click();
  await page.getByLabel("Поиск по названию").fill(exercise);
  await page.getByRole("button", { name: `Выбрать упражнение «${exercise}»` }).click();
  await page.getByRole("button", { name: "Добавить в план", exact: true }).click();
}

async function expectNoCompletion(view: Page | Locator) {
  await expect(view.getByRole("checkbox")).toHaveCount(0);
  await expect(
    view.getByRole("button", { name: /Отметить .*выполненным|Снять отметку выполнения/ }),
  ).toHaveCount(0);
  await expect(view.getByRole("progressbar")).toHaveCount(0);
}

export function planTests() {
  test("catalog icons move in a new and saved plan while personal exercises stay still", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/app/workouts/plans/new?date=2096-08-26");
    await page.getByLabel("Название тренировки").fill("Техника");
    await addToPlan(page, "Приседания");
    await page.getByRole("button", { name: /Добавить подход/ }).click();
    await page.getByLabel(/^Повторения/).fill("12");
    await addToPlan(page, "Бег");
    await page.getByLabel(/^Время, мин/).fill("20");
    await page.getByLabel(/^Дистанция, км/).fill("3");
    await page.getByRole("button", { name: "Вернуться к плану" }).click();
    await page.getByRole("button", { name: "Добавить ещё" }).click();
    await page.getByRole("button", { name: "Создать упражнение" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Название").fill("Тяга резинки");
    await dialog.getByRole("combobox").selectOption("back");
    await dialog.getByRole("button", { name: "Создать и добавить" }).click();

    async function checkIcons(view: Locator) {
      await expect(view.getByRole("button", { name: /Показать технику упражнения/ })).toHaveCount(
        2,
      );
      await expect(
        view.getByRole("button", { name: /Показать технику.*Тяга резинки/ }),
      ).toHaveCount(0);
      const personal = view.getByRole("img", { name: "Личное упражнение" });
      await expect(personal).toBeVisible();
      const still = await personal.innerHTML();
      for (const name of ["Приседания", "Бег"]) {
        const icon = view.getByRole("img", { name: `Техника упражнения «${name}»` });
        await icon.scrollIntoViewIfNeeded();
        const start = await icon.innerHTML();
        await expect.poll(() => icon.innerHTML()).not.toBe(start);
      }
      expect(await personal.innerHTML()).toBe(still);
    }

    async function watch(name: string, goal: string, escape = false) {
      const trigger = page.getByRole("button", { name: `Показать технику упражнения «${name}»` });
      await trigger.click();
      const viewer = page.getByRole("dialog", { name, exact: true });
      await expect(viewer).toContainText(goal);
      const stage = viewer.getByRole("img");
      const initial = await stage.innerHTML();
      await expect.poll(() => stage.innerHTML()).not.toBe(initial);
      await viewer.getByRole("button", { name: "Пауза" }).click();
      await viewer.getByRole("button", { name: "Продолжить" }).click();
      if (escape) await page.keyboard.press("Escape");
      else await viewer.getByRole("button", { name: "Закрыть" }).click();
      await expect(viewer).toHaveCount(0);
      await expect(trigger).toBeFocused();
    }

    await checkIcons(page.getByRole("list", { name: "Упражнения" }));
    await watch("Приседания", "Цель · 12 повторений");
    await expect(page.getByLabel(/^Повторения/)).toHaveValue("12");
    const saved = page.waitForResponse("**/api/v1/workouts/plans");
    await page.getByRole("button", { name: "Сохранить план" }).click();
    const response = await saved;
    const { id, version, exercises } = await response.json();
    const headers = {
      Origin: new URL(response.url()).origin,
      "X-CSRF-Token": response.request().headers()["x-csrf-token"],
    };
    const planPath = "**/api/v1/workouts/*/plan";
    await page.route(planPath, (route) => route.fulfill({ status: 503 }));
    await page.getByRole("button", { name: /Техника/ }).click();
    await expect(dialog.getByRole("alert")).toContainText("Не удалось загрузить цели");
    await expect(dialog.getByRole("img")).toHaveCount(0);
    await page.unroute(planPath);
    await dialog.getByRole("button", { name: "Повторить" }).click();
    await expect(dialog).toContainText("20 мин");
    await checkIcons(dialog);
    await watch("Бег", "Цель · 20 мин · 3 км", true);
    await expect(dialog).toContainText("3 км");
    await expect(dialog).toContainText("Запланировано");
    await page.keyboard.press("Escape");
    await page.getByRole("link", { name: /Изменить план/ }).click();
    await checkIcons(page.getByRole("region", { name: "Упражнения плана" }));
    await watch("Приседания", "Цель · 12 повторений");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.clock.install();
    await page.getByRole("button", { name: "Изменить", exact: true }).click();
    const run = page.getByRole("img", { name: "Техника упражнения «Бег»" });
    await run.scrollIntoViewIfNeeded();
    const preview = await run.innerHTML();
    await page.clock.runFor(400);
    expect(await run.innerHTML()).toBe(preview);
    await page.getByRole("button", { name: "Показать технику упражнения «Бег»" }).click();
    await dialog.getByRole("button", { name: "Воспроизвести" }).click();
    await dialog.getByRole("button", { name: "Закрыть" }).click();
    await expect(page.getByLabel(/^Время, мин/)).toHaveValue("20");

    // The following catalog tests use the same account.
    const plan = await page.request.delete(`/api/v1/workouts/${id}/plan?version=${version}`, {
      headers,
    });
    expect(plan.status()).toBe(204);
    const archive = await page.request.put(`/api/v1/exercises/${exercises[2].exerciseId}/archive`, {
      headers,
    });
    expect(archive.status()).toBe(204);
  });

  test("appends several exercises to a plan without replacing goals or earlier blocks", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/app/workouts/plans/new?date=2097-06-12");
    await page.getByLabel("Название тренировки").fill("Два блока приседаний и бег");
    await addToPlan(page, "Приседания");
    await page.getByRole("button", { name: /Добавить подход/ }).click();
    await page.getByLabel(/^Повторения/).fill("8");
    await page.getByRole("button", { name: "Добавить упражнение" }).click();
    const header = page.locator("header");
    await expect(header.getByRole("button", { name: "Создать упражнение" })).toBeVisible();
    await expect(header.getByRole("link", { name: "Профиль" })).toBeHidden();
    const select = (name: string) =>
      page.getByRole("button", { name: `Выбрать упражнение «${name}»` });
    await editFilters(page, () => chooseGroup(page, "Ноги"));
    await select("Приседания").click();
    await editFilters(page, () => chooseGroup(page, "Грудь"));
    await select("Жим штанги лёжа").click();
    await page.getByRole("radio", { name: "Кардио" }).check();
    await select("Бег").click();
    await page.getByRole("button", { name: "Убрать «Жим штанги лёжа» из выбора" }).click();
    await page.getByRole("button", { name: "Добавить в план", exact: true }).click();
    await expect(page.getByRole("list", { name: "Упражнения" }).getByRole("heading")).toHaveText([
      "Приседания",
      "Приседания",
      "Бег",
    ]);
    await expect(page.getByLabel(/^Повторения/)).toHaveValue("8");
    await page.getByRole("button", { name: "Сохранить план" }).click();
    await expect(page.getByRole("button", { name: /Два блока приседаний и бег/ })).toContainText(
      "Приседания, Приседания, Бег",
    );
  });

  for (const width of [390, 1280]) {
    test(`edit a saved plan, delete one of two and move the last across years at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 844 });
      const year = width === 390 ? 2091 : 2093;
      await page.clock.setFixedTime(new Date(`${year}-12-30T12:00:00Z`));
      const main = page.getByRole("main");
      const button = (name: string) => main.getByRole("button", { name, exact: true });
      const dialog = page.getByRole("dialog");
      const selected = main.getByRole("button", { pressed: true });
      const edit = main.getByRole("link", { name: /Изменить план/ });
      await page.goto(`/app/workouts/plans/new?date=${year}-12-31`);
      await button("Сохранить план").click();
      await expect(edit).toHaveCount(1);
      await edit.click();
      await expect(main.getByRole("heading", { level: 1 })).toHaveText("Изменить план");
      await page.reload();
      await main.getByLabel("Название тренировки").fill("Грудь и кардио");
      await main.getByLabel("Заметки").fill("Бег в спокойном темпе");
      await button("Изменить").click();
      await addToPlan(page, "Жим штанги лёжа");
      const addSet = page.getByRole("button", { name: /Добавить подход/ });
      await addSet.click();
      await page.getByLabel(/^Вес, кг.*подход 1/).fill("62,5");
      await addSet.click();
      await addSet.click();
      await addToPlan(page, "Бег");
      await page.getByLabel(/^Время, мин/).fill("20");
      await page.getByLabel(/^Дистанция, км/).fill("3");
      await button("Вернуться к плану").click();
      await button("Готово").click();
      await expect(main).toContainText("3 подхода");
      await expect(main).toContainText("20 мин · 3 км");
      await expectNoCompletion(page);
      await button("Сохранить изменения").click();
      await expect(selected).toHaveAccessibleName(/31 декабря .*1 план/);
      await main.getByRole("link", { name: "Запланировать ещё" }).click();
      await button("Сохранить план").click();
      await expect(selected).toHaveAccessibleName(/31 декабря .*2 плана/);
      await expect(edit).toHaveCount(2);
      await edit.last().click();
      await button("Удалить план").click();
      await expect(dialog).toContainText("История занятий сохранится");
      await dialog.getByRole("button", { name: "Оставить план" }).click();
      await expect(dialog).toHaveCount(0);
      await button("Удалить план").click();
      await dialog.getByRole("button", { name: "Удалить план" }).click();
      await expect(selected).toHaveAccessibleName(/31 декабря .*1 план/);
      await expect(selected).toHaveAttribute("data-planned", "true");
      await expect(main.getByText("1 план", { exact: true })).toBeVisible();
      await edit.click();
      await expect(main.getByLabel("Название тренировки")).toHaveValue("Грудь и кардио");
      await main.getByLabel("Заметки").fill("Новая заметка");
      await button("Дата").click();
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      await button("Перенести").click();
      await expect(dialog).toContainText("изменения");
      const date = dialog.getByLabel("Новая дата");
      await date.fill(`${year}-12-30`);
      await expect(dialog.getByRole("button", { name: /Перенести/ })).toBeDisabled();
      await date.fill(`${year}-12-31`);
      await expect(dialog.getByRole("button", { name: /Перенести/ })).toBeDisabled();
      await date.fill(`${year + 1}-01-01`);
      await dialog.getByRole("button", { name: "Перенести на 1 января" }).click();
      await expect(selected).toHaveAccessibleName(/1 января .*1 план/);
      await expect(selected).toHaveAttribute("data-planned", "true");
      await expect(main.getByText("1 план", { exact: true })).toBeVisible();
      await expect(main.getByText("План перенесён с 31 декабря.")).toBeVisible();
      await main.getByRole("button", { name: /Грудь и кардио/ }).click();
      await expect(dialog).toContainText("Новая заметка");
      await expect(dialog).toContainText("62,5");
      await expect(dialog).toContainText("3 км");
      await page.keyboard.press("Escape");
      await button("Предыдущий месяц").click();
      const old = main.getByRole("button", { name: /31 декабря/ });
      await expect(old).toHaveAccessibleName(/нет тренировок/);
      await expect(old).toHaveAttribute("data-planned", "false");
      await expect(main.getByText("Нет тренировок", { exact: true })).toBeVisible();
      await old.click();
      await expect(edit).toHaveCount(0);
    });

    test(`mixed goals survive reordering, saving and reopening at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      const month = width === 390 ? "03" : "05";
      await page.clock.setFixedTime(new Date(`2097-${month}-01T10:00:00Z`));
      await page.goto(`/app/workouts/plans/new?date=2097-${month}-02`);
      await page.getByLabel("Название тренировки").fill("Смешанный план");
      await page.getByLabel("Заметки").fill("Без спешки");
      await addToPlan(page, "Жим штанги лёжа");
      const addSet = page.getByRole("button", { name: /Добавить подход.*Жим/ });
      await expect(addSet).toBeVisible();
      await expect(page.getByLabel(/^Вес, кг/)).toHaveCount(0);
      await addSet.click();
      const weight = page.getByLabel(/^Вес, кг.*подход 1/);
      const save = page.getByRole("button", { name: "Сохранить план" });
      await weight.fill("62,");
      await expect(save).toBeDisabled();
      await weight.fill("62,5");
      await page.getByLabel(/^Повторения.*подход 1/).fill("12");
      await addSet.click();
      await page.getByLabel(/^Повторения.*подход 2/).fill("4");
      await page.getByRole("button", { name: /Удалить подход 2/ }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Удалить" }).click();
      await addSet.click();
      await addToPlan(page, "Подтягивания");
      await page.getByRole("button", { name: /Добавить подход.*Подтягивания/ }).click();
      await page.getByLabel(/^Дополнительный вес, кг/).fill("2.5");
      await addToPlan(page, "Бег");
      await expect(page.getByRole("button", { name: /Убрать из плана/ })).toHaveCount(3);
      await expect(page.getByRole("button", { name: /Изменить порядок/ })).toHaveCount(3);
      await page.getByLabel(/^Дистанция, км/).fill("3,025");
      await expectNoCompletion(page);
      await page.getByRole("button", { name: "Вернуться к плану" }).click();
      await page.getByRole("button", { name: /Изменить порядок.*Бег/ }).press("ArrowUp");
      await expect(weight).toHaveValue("62,5");
      await expectNoCompletion(page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      await save.click();
      await expect(page).toHaveURL("/app/calendar");
      const entry = page.getByRole("button", { name: /Смешанный план/ });
      await expect(entry).toContainText("Жим штанги лёжа, Бег, Подтягивания");
      await page.reload();
      await page.getByRole("button", { name: /, 2 .*2097.*1 план/ }).click();
      await entry.click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toContainText("Без спешки");
      const bench = dialog.getByRole("table").first();
      await expect(bench.getByRole("rowheader")).toHaveText(["1", "2"]);
      await expect(bench.getByRole("cell")).toHaveText(["62,5", "12", "—", "—"]);
      await expect(dialog).toContainText("3,025 км");
      await expect(dialog.getByRole("table").last()).toContainText("Доп. вес");
      await expect(dialog.getByRole("table").last()).toContainText("2,5");
      await expectNoCompletion(dialog);
      expect((await page.request.get("/api/v1/workouts/active")).status()).toBe(204);
    });
  }

  test("moving one of two plans onto an occupied day keeps both rings and the monthly total", async ({
    page,
  }) => {
    await page.clock.setFixedTime(new Date("2089-12-01T10:00:00Z"));
    const main = page.getByRole("main");
    for (const [day, name] of [
      ["14", "Растяжка"],
      ["14", "Бег"],
      ["16", "Грудь"],
    ]) {
      await page.goto("/app/workouts/plans/new?date=2089-12-" + day);
      await main.getByLabel("Название тренировки").fill(name);
      await main.getByRole("button", { name: "Сохранить план" }).click();
      await expect(main.getByRole("button", { name: new RegExp(name) })).toBeVisible();
    }
    const source = main.getByRole("button", { name: /14 декабря/ });
    await source.click();
    await main.getByRole("link", { name: "Изменить план «Бег»" }).click();
    await main.getByRole("button", { name: "Перенести" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Новая дата").fill("2089-12-16");
    await dialog.getByRole("button", { name: "Перенести на 16 декабря" }).click();
    const selected = main.getByRole("button", { pressed: true });
    await expect(selected).toHaveAccessibleName(/16 декабря .*2 плана/);
    await expect(selected).toHaveAttribute("data-planned", "true");
    await expect(source).toHaveAttribute("data-planned", "true");
    await expect(source).toHaveAccessibleName(/14 декабря .*1 план/);
    await expect(main.getByText("3 плана", { exact: true })).toBeVisible();
    await expect(main.getByRole("button", { name: /Бег|Грудь/ })).toHaveCount(2);
    await source.click();
    await expect(main.getByRole("button", { name: /Растяжка/ })).toBeVisible();
    await expect(main.getByRole("button", { name: /Бег/ })).toHaveCount(0);
  });

  test("stale plan edits cannot overwrite another tab, retry keeps the draft and the same month totals", async ({
    page,
    context,
  }) => {
    await page.clock.setFixedTime(new Date("2090-01-02T12:00:00Z"));
    await page.goto("/app/workouts/plans/new?date=2090-01-05");
    const main = page.getByRole("main");
    const edit = main.getByRole("link", { name: /Изменить план/ });
    const save = main.getByRole("button", { name: "Сохранить изменения" });
    const name = main.getByLabel("Название тренировки");
    await main.getByRole("button", { name: "Сохранить план" }).click();
    await edit.click();
    await name.fill("Мои правки");
    const second = await context.newPage();
    await second.goto(page.url());
    await second.getByRole("textbox", { name: "Название тренировки" }).fill("Из другой вкладки");
    await second.getByRole("button", { name: "Сохранить изменения" }).click();
    await expect(second.getByRole("button", { name: /Из другой вкладки/ })).toBeVisible();
    await second.close();
    await save.click();
    await expect(main.getByRole("alert")).toContainText("План изменён");
    await expect(name).toHaveValue("Мои правки");
    await main.getByRole("button", { name: "Загрузить актуальную версию" }).click();
    await expect(name).toHaveValue("Из другой вкладки");
    await name.fill("Перенос");
    await main.getByRole("button", { name: "Перенести" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Новая дата").fill("2090-01-07");
    await page.route("**/api/v1/workouts/*/plan", (route) => route.fulfill({ status: 503 }), {
      times: 1,
    });
    await dialog.getByRole("button", { name: "Перенести на 7 января" }).click();
    await expect(dialog.getByRole("alert")).toBeVisible();
    await expect(dialog.getByLabel("Новая дата")).toHaveValue("2090-01-07");
    await dialog.getByRole("button", { name: "Повторить" }).click();
    await expect(main.getByRole("button", { name: /5 января/ }).first()).toHaveAttribute(
      "data-planned",
      "false",
    );
    await expect(main.getByRole("button", { pressed: true })).toHaveAccessibleName(
      /7 января .*1 план/,
    );
    await expect(main.getByText("1 план", { exact: true })).toBeVisible();
    await expect(main.getByRole("button", { name: /Перенос/ })).toBeVisible();
    await edit.click();
    await name.fill("Не сохранять");
    await main.getByRole("link", { name: "Назад" }).click();
    await expect(main.getByRole("button", { name: /Перенос/ })).toBeVisible();
    await edit.click();
    await main.getByRole("button", { name: "Удалить план" }).click();
    await page.route("**/api/v1/workouts/*/plan?version=*", async (route) => {
      const response = await route.fetch();
      expect(response.status()).toBe(204);
      await route.abort();
    });
    await dialog.getByRole("button", { name: "Удалить план" }).click();
    await expect(main.getByRole("button", { pressed: true })).toHaveAccessibleName(
      /7 января .*нет тренировок/,
    );
    await expect(main.getByText("Нет тренировок", { exact: true })).toBeVisible();
  });

  test("closing the catalog preserves goals, removing a repeated exercise affects only its block", async ({
    page,
  }) => {
    await page.goto("/app/workouts/plans/new?date=2097-06-11");
    await addToPlan(page, "Подтягивания");
    await page.getByRole("button", { name: /Добавить подход/ }).click();
    await page.getByLabel(/^Повторения/).fill("8");
    await addToPlan(page, "Подтягивания");
    await page.route("**/api/v1/exercises", (route) => route.fulfill({ status: 503 }));
    await page.getByRole("button", { name: /Добавить упражнение|Добавить ещё/ }).click();
    const retry = page.getByRole("button", { name: "Повторить" });
    await expect(retry).toBeVisible();
    await page.unroute("**/api/v1/exercises");
    await retry.click();
    await page.getByRole("button", { name: "Выбрать упражнение «Бег»" }).click();
    await page.getByRole("button", { name: /Закрыть/ }).click();
    const remove = page.getByRole("button", { name: /Убрать из плана/ });
    await expect(remove).toHaveCount(2);
    await remove.last().click();
    await expect(page.getByLabel(/^Повторения/)).toHaveValue("8");
    await remove.click();
    await page.getByRole("dialog").getByRole("button", { name: "Удалить" }).click();
    await expect(page.getByText("Пока нет упражнений")).toBeVisible();
    await expect(page.getByRole("button", { name: "Сохранить план" })).toBeEnabled();
  });

  test("save just a date and add a second plan without starting a workout", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.clock.setFixedTime(new Date("2095-12-30T12:00:00Z"));
    await page.goto("/app/calendar");
    const main = page.getByRole("main");
    await main.getByRole("button", { name: /31 декабря 2095/ }).click();
    await main.getByRole("link", { name: "Запланировать тренировку" }).click();
    const date = main.getByLabel("Дата", { exact: true });
    const save = main.getByRole("button", { name: "Сохранить план" });
    await expect(date).toHaveValue("2095-12-31");
    await expect(save).toBeInViewport();
    await expect(save).toBeEnabled();
    await date.fill("2096-01-01");
    await expect(main.locator("header")).toContainText("1 января");
    await save.click();
    await expect(page).toHaveURL("/app/calendar");
    const day = main.getByRole("button", { pressed: true });
    await expect(day).toHaveAccessibleName(/1 января 2096.*1 план/);
    await expect(day).toHaveAttribute("data-planned", "true");
    await expect(day).toHaveAttribute("data-marked", "false");
    await expect(main.getByRole("button", { name: /Без названия/ })).toBeVisible();

    await page.setViewportSize({ width: 1440, height: 900 });
    await main.getByRole("link", { name: "Запланировать ещё" }).click();
    await expect(date).toHaveValue("2096-01-01");
    await main.getByLabel("Название тренировки").fill("Растяжка");
    await main.getByLabel("Заметки").fill("Вечером\nНа коврике");
    await save.click();
    await expect(day).toHaveAccessibleName(/1 января 2096.*2 плана/);
    await expect(main.getByText("2 плана", { exact: true })).toBeVisible();
    await page.reload();
    await main.getByRole("button", { name: "Следующий месяц" }).click();
    await main.getByRole("button", { name: /1 января 2096.*2 плана/ }).click();
    await expect(main.getByText("Запланировано")).toHaveCount(2);
    await main.getByRole("button", { name: /Растяжка/ }).click();
    await expect(page.getByRole("dialog")).toContainText("Вечером На коврике");
    await page.keyboard.press("Escape");
    expect((await page.request.get("/api/v1/workouts/active")).status()).toBe(204);
  });

  test("a failed save keeps the edited date and all goals until retry succeeds", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/app/workouts/plans/new?date=2096-11-30");
    const name = page.getByLabel("Название тренировки");
    const date = page.getByLabel("Дата", { exact: true });
    const notes = page.getByLabel("Заметки", { exact: true });
    await name.fill("Грудь и кардио");
    await date.fill("2096-12-21");
    await notes.fill("Без спешки");
    await addToPlan(page, "Жим штанги лёжа");
    await page.getByRole("button", { name: /Добавить подход/ }).click();
    await page.getByLabel(/^Вес, кг/).fill("62,5");
    await page.getByLabel(/^Повторения/).fill("12");
    await addToPlan(page, "Бег");
    await page.getByLabel(/^Время, мин/).fill("20");
    await page.getByLabel(/^Дистанция, км/).fill("3");
    await page.getByRole("button", { name: "Вернуться к плану" }).click();
    await page.getByRole("button", { name: /Изменить порядок.*Бег/ }).press("ArrowUp");

    await page.route("**/api/v1/workouts/plans", (route) => route.fulfill({ status: 503 }), {
      times: 2,
    });
    const save = page.getByRole("button", { name: "Сохранить план" });
    await save.click();
    const dialog = page.getByRole("dialog", { name: "План не сохранён" });
    await expect(dialog).toHaveAccessibleDescription(
      "Не удалось сохранить тренировку на 21 декабря. Все поля остались заполненными. Проверьте соединение и попробуйте ещё раз.",
    );
    await dialog.getByRole("button", { name: "Вернуться к плану" }).click();
    await page.getByRole("button", { name: "Название, дата и заметки" }).click();
    await expect(name).toHaveValue("Грудь и кардио");
    await expect(date).toHaveValue("2096-12-21");
    await expect(notes).toHaveValue("Без спешки");
    await expect(page.getByLabel(/^Вес, кг/)).toHaveValue("62,5");
    await expect(page.getByLabel(/^Повторения/)).toHaveValue("12");
    await expect(page.getByLabel(/^Время, мин/)).toHaveValue("20");
    await expect(page.getByLabel(/^Дистанция, км/)).toHaveValue("3");

    await save.click();
    await dialog.getByRole("button", { name: "Повторить" }).click();
    await expect(page).toHaveURL("/app/calendar");
    await expect(page.getByRole("button", { pressed: true })).toHaveAccessibleName(
      /21 декабря 2096.*1 план/,
    );
    await expect(page.getByRole("button", { name: /Грудь и кардио/ })).toContainText(
      "Бег, Жим штанги лёжа",
    );
  });

  test("retry recovers the committed plan after a lost response", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.clock.setFixedTime(new Date("2096-04-04T10:00:00Z"));
    await page.goto("/app/workouts/plans/new?date=2096-04-05");
    const name = page.getByLabel("Название тренировки");
    const notes = page.getByLabel("Заметки", { exact: true });
    await name.fill("Прогулка");
    await notes.fill("До озера");
    await addToPlan(page, "Ходьба");
    await page.getByLabel(/^Время, мин/).fill("20");
    await page.getByRole("button", { name: "Вернуться к плану" }).click();
    await page.getByRole("button", { name: "Название, дата и заметки" }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    const payloads: unknown[] = [];
    await page.route("**/api/v1/workouts/plans", async (route) => {
      payloads.push(route.request().postDataJSON());
      const response = await route.fetch();
      if (payloads.length === 1) {
        expect(response.status()).toBe(201);
        await route.abort();
      } else {
        expect(response.status()).toBe(200);
        await route.fulfill({ response });
      }
    });
    const save = page.getByRole("button", { name: "Сохранить план" });
    await save.click();
    const dialog = page.getByRole("dialog", { name: "План не сохранён" });
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAccessibleDescription(
      /^Не удалось сохранить тренировку на 5 апреля\./,
    );
    await expect(name).toHaveValue("Прогулка");
    await expect(notes).toHaveValue("До озера");
    await expect(page.getByLabel(/^Время, мин/)).toHaveValue("20");
    await dialog.getByRole("button", { name: "Повторить" }).click();
    await expect(page.getByRole("button", { pressed: true })).toHaveAccessibleName(
      /5 апреля.*1 план/,
    );
    await expect(page.getByRole("button", { name: /Прогулка/ })).toHaveCount(1);
    expect(payloads).toHaveLength(2);
    expect(payloads[1]).toEqual(payloads[0]);
  });

  test("editing after a lost response reports the conflict without creating another plan", async ({
    page,
  }) => {
    await page.goto("/app/workouts/plans/new?date=2096-08-10");
    const name = page.getByLabel("Название тренировки");
    const save = page.getByRole("button", { name: "Сохранить план" });
    await name.fill("Утренняя прогулка");
    await page.route(
      "**/api/v1/workouts/plans",
      async (route) => {
        expect((await route.fetch()).status()).toBe(201);
        await route.abort();
      },
      { times: 1 },
    );
    await save.click();
    await expect(page.getByRole("dialog", { name: "План не сохранён" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(name).toHaveValue("Утренняя прогулка");
    await name.fill("Вечерняя прогулка");
    await save.click();
    await expect(
      page.getByText("План уже сохранён с другими данными. Проверьте запись в календаре."),
    ).toBeVisible();
    await expect(name).toHaveValue("Вечерняя прогулка");
    await page.getByRole("link", { name: "Назад" }).click();
    await expect(page.getByRole("button", { pressed: true })).toHaveAccessibleName(
      /10 августа 2096.*1 план/,
    );
    await expect(page.getByRole("button", { name: /Утренняя прогулка/ })).toBeVisible();
  });

  test("back discards unsaved edits and an open form keeps them at midnight", async ({ page }) => {
    await page.clock.install({ time: new Date("2096-06-15T20:59:00Z") });
    await page.goto("/app/workouts/plans/new?date=2096-06-16");
    const date = page.getByLabel("Дата", { exact: true });
    const name = page.getByLabel("Название тренировки");
    const save = page.getByRole("button", { name: "Сохранить план" });
    await expect(save).toBeEnabled();
    await name.fill("Утренняя пробежка");
    await page.clock.fastForward(61_000);
    await expect(date).toHaveAttribute("min", "2096-06-16");
    await expect(save).toBeEnabled();
    await date.fill("2096-06-15");
    await expect(page.getByText("Выберите сегодня или более позднюю дату.")).toBeVisible();
    await expect(save).toBeDisabled();
    await expect(name).toHaveValue("Утренняя пробежка");
    await date.fill("2096-06-18");
    await expect(save).toBeEnabled();
    await page.getByRole("link", { name: "Назад" }).click();
    await expect(page.getByRole("button", { pressed: true })).toHaveAccessibleName(
      /16 июня.*нет тренировок/,
    );
    await expect(page.getByRole("link", { name: "Запланировать тренировку" })).toBeVisible();
    await page.goto("/app/workouts/plans/new?date=2096-06-15");
    await expect(page).toHaveURL("/app/calendar");
    await page.goto("/app/workouts/plans/new?date=2096-02-31");
    await expect(page).toHaveURL("/app/calendar");
  });

  test("returning before a slow save finishes refreshes the open calendar", async ({ page }) => {
    await page.clock.setFixedTime(new Date("2096-07-01T10:00:00Z"));
    await page.goto("/app/calendar");
    const day = page.getByRole("button", { name: /3 июля 2096/ }).first();
    await day.click();
    await page.getByRole("link", { name: "Запланировать тренировку" }).click();
    const pending = Promise.withResolvers<void>();
    let requests = 0;
    await page.route("**/api/v1/workouts/plans", async (route) => {
      requests++;
      await pending.promise;
      await route.continue();
    });
    try {
      await page.getByRole("button", { name: "Сохранить план" }).dblclick();
      await expect(page.getByRole("button", { name: "Сохраняем…" })).toBeDisabled();
      await expect(page.getByLabel("Заметки")).toBeDisabled();
      await page.goBack();
      await expect(day).toHaveAccessibleName(/нет тренировок/);
    } finally {
      pending.resolve();
    }
    await expect(day).toHaveAccessibleName(/1 план/);
    await expect(page.getByText("Запланировано")).toHaveCount(1);
    expect(requests).toBe(1);
  });

  test("rechecks a rejected session but sends an expired session straight to login", async ({
    page,
  }) => {
    await page.goto("/app/workouts/plans/new?date=2096-09-10");
    const save = page.getByRole("button", { name: "Сохранить план" });
    await page.getByLabel("Заметки").fill("Вечером");
    await page.route("**/api/v1/workouts/plans", (route) => route.fulfill({ status: 403 }), {
      times: 1,
    });
    const session = page.waitForResponse("**/api/v1/auth/session");
    await save.click();
    expect((await session).status()).toBe(200);
    await expect(page.getByLabel("Заметки")).toHaveValue("Вечером");
    await page.context().clearCookies();
    await page.route("**/api/v1/auth/session", (route) => route.abort());
    await save.click();
    await expect(page).toHaveURL("/login");
  });
}
