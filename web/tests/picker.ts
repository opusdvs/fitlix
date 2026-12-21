import type { Page } from "@playwright/test";

export async function addExercise(page: Page, name: string) {
  await page.getByRole("button", { name: `Выбрать упражнение «${name}»` }).click();
  await page.getByRole("button", { name: "Добавить в тренировку", exact: true }).click();
}
