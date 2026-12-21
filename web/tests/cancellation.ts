import { expect, test, type Page } from "@playwright/test";
import { addExercise } from "./picker";

const active = "/api/v1/workouts/active";
const cancellation = "**/workouts/*/cancellation";
const cancel = (page: Page) =>
  page.getByRole("button", { name: "Отменить тренировку", exact: true });
const dialog = (page: Page) => page.getByRole("dialog", { name: "Отменить тренировку?" });
const confirm = (page: Page) => dialog(page).getByRole("button", { name: "Отменить тренировку" });
const resume = (page: Page) => dialog(page).getByRole("button", { name: "Продолжить запись" });
const notes = (page: Page) => page.getByLabel("Заметки", { exact: true });

export function cancellationTests() {
  test.use({ viewport: { width: 390, height: 844 } });

  test("keeps an incomplete draft on dismiss and cancels an empty workout only once", async ({
    page,
  }) => {
    const initial = await (await page.request.get(active)).json();
    const pending = Promise.withResolvers<void>();
    let requests = 0;
    await page.route(cancellation, async (route) => {
      requests++;
      await pending.promise;
      await route.continue();
    });
    const date = page.getByLabel("Дата", { exact: true });
    await date.clear();
    await notes(page).fill("Передышка");
    await cancel(page).click();
    await expect(dialog(page)).toHaveAccessibleDescription(
      "Введённые результаты будут удалены. Восстановить их не получится.",
    );
    for (const width of [320, 390, 1024, 1440]) {
      await page.setViewportSize({ width, height: width === 320 ? 568 : 844 });
      await expect(dialog(page)).toBeInViewport({ ratio: 1 });
      await expect(resume(page)).toBeInViewport({ ratio: 1 });
      expect((await dialog(page).boundingBox())!.width).toBe(Math.min(358, width - 32));
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
    await page.keyboard.press("Escape");
    await expect(cancel(page)).toBeFocused();
    await cancel(page).click();
    await resume(page).click();
    await expect(cancel(page)).toBeFocused();
    await expect(notes(page)).toHaveValue("Передышка");
    await expect(date).toHaveValue("");
    expect(requests).toBe(0);
    await cancel(page).click();
    await confirm(page).dblclick();
    await page.keyboard.press("Escape");
    await expect(dialog(page).getByRole("button", { name: "Отменяем…" })).toBeDisabled();
    await expect(resume(page)).toBeDisabled();
    pending.resolve();
    await expect(page).toHaveURL("/app");
    expect(requests).toBe(1);
    expect((await page.request.get(active)).status()).toBe(204);
    await expect(page.getByText(/Тренировка за .* сохранена/)).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Текущая неделя" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Продолжить тренировку" })).toHaveCount(0);
    await page
      .getByRole("navigation")
      .getByRole("button", { name: /^Начать/ })
      .click();
    await expect(notes(page)).toHaveValue("");
    expect((await (await page.request.get(active)).json()).id).not.toBe(initial.id);
  });

  test("warns before discarding another tab's new edits and reconciles a lost reply", async ({
    page,
    context,
  }) => {
    await page.getByRole("link", { name: "Открыть каталог" }).click();
    await addExercise(page, "Бег");
    await expect(page.getByText("Изменения сохранены")).toBeVisible();
    await expect(cancel(page)).toHaveCount(0);
    const other = await context.newPage();
    await other.goto("/app/workouts/new");
    const distance = other.getByLabel(/Дистанция, км, «Бег»/);
    await expect(distance).toBeEnabled();
    await page.getByRole("button", { name: "Название, дата и заметки" }).click();
    let attempts = 0;
    await page.route(cancellation, async (route) => {
      attempts++;
      const response = await route.fetch();
      expect(response.status()).toBe(204);
      await route.abort();
    });
    const warning = dialog(page).getByText(
      "В другой вкладке есть несохранённые изменения. Они тоже будут удалены.",
    );
    // At 390px the trigger can sit directly under the dialog's destructive button.
    await cancel(page).dblclick();
    await expect(warning).toHaveCount(0);
    await expect(confirm(page)).toBeEnabled();
    expect(attempts).toBe(0);
    await distance.fill("2,");
    await confirm(page).click();
    await expect(warning).toBeVisible();
    expect(attempts).toBe(0);
    await resume(page).click();
    await expect(distance).toHaveValue("2,");
    await cancel(page).click();
    await expect(warning).toBeVisible();
    await confirm(page).click();
    await expect(page).toHaveURL("/app");
    expect(attempts).toBe(1);
    await expect(distance).toHaveCount(0);
    await expect(
      other.getByRole("main").getByRole("button", { name: "Начать тренировку" }),
    ).toBeVisible();
    expect(
      await page.evaluate(() =>
        Object.keys(localStorage).filter((key) => key.startsWith("fitlix.workout.")),
      ),
    ).toEqual([]);
    await other.reload();
    await expect(distance).toHaveCount(0);
    expect((await page.request.get(active)).status()).toBe(204);
  });

  test("waits for the in-flight save, keeps queued changes on failure and retries cancellation", async ({
    page,
  }) => {
    const initial = await (await page.request.get(active)).json();
    const pending = Promise.withResolvers<void>();
    const versions: number[] = [];
    const saves: string[] = [];
    await page.route("**/workouts/*/details", async (route) => {
      saves.push(route.request().postDataJSON().notes);
      await pending.promise;
      await route.continue();
    });
    await page.route(cancellation, async (route) => {
      versions.push(route.request().postDataJSON().version);
      if (versions.length === 1)
        await route.fulfill({ status: 503, json: { code: "unavailable" } });
      else await route.continue();
    });
    const first = page.waitForRequest("**/workouts/*/details");
    await notes(page).fill("Первая");
    await notes(page).blur();
    await first;
    await notes(page).fill("Вторая");
    await cancel(page).click();
    await confirm(page).click();
    await expect(resume(page)).toBeDisabled();
    expect(versions).toEqual([]);
    pending.resolve();
    await expect(dialog(page).getByRole("alert")).toContainText("Не удалось подтвердить отмену");
    expect(versions).toEqual([initial.version + 1]);
    expect(
      await page.evaluate(() =>
        Object.values(localStorage).some((value) => value.includes("Вторая")),
      ),
    ).toBe(true);
    await dialog(page).getByRole("button", { name: "Повторить" }).click();
    await expect(page).toHaveURL("/app");
    expect(versions).toEqual([initial.version + 1, initial.version + 1]);
    expect(saves).toEqual(["Первая"]);
  });

  test("requires a fresh confirmation after another tab saves a newer version", async ({
    page,
    context,
  }) => {
    const other = await context.newPage();
    await other.goto("/app/workouts/new");
    await cancel(page).click();
    await notes(other).fill("Из другой вкладки");
    await notes(other).blur();
    await expect(other.getByText("Изменения сохранены")).toBeVisible();
    await confirm(page).click();
    await expect(dialog(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Сверить изменения" }).click();
    await expect(page.getByRole("dialog")).toContainText("Из другой вкладки");
    await page.getByRole("button", { name: "Загрузить из аккаунта" }).click();
    await expect(notes(page)).toHaveValue("Из другой вкладки");
    expect((await page.request.get(active)).status()).toBe(200);
    await cancel(page).click();
    await confirm(page).click();
    await expect(page).toHaveURL("/app");
  });
}
