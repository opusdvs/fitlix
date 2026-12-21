import { expect, type Page } from "@playwright/test";

const draft = "Черновик перед выходом";

export async function leavePendingWorkout(page: Page) {
  await page.goto("/app");
  await page.getByRole("main").getByRole("button", { name: "Начать тренировку" }).click();
  await page.route("**/workouts/*/details", (route) => route.abort());
  const notes = page.getByLabel("Заметки", { exact: true });
  await notes.fill(draft);
  await notes.blur();
  await expect(page.getByRole("button", { name: "Повторить", exact: true })).toBeVisible();
}

export async function expectDraftOnDevice(page: Page, present: boolean) {
  expect(
    await page.evaluate(
      (text) => Object.values(localStorage).some((value) => value.includes(text)),
      draft,
    ),
  ).toBe(present);
}
