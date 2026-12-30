import { expect, type Page } from "@playwright/test";

export async function addExercise(page: Page, name: string) {
  await page.getByRole("button", { name: `Выбрать упражнение «${name}»` }).click();
  await page.getByRole("button", { name: "Добавить в тренировку", exact: true }).click();
}

export function usesFilterSheet(page: Page) {
  return page.viewportSize()!.width < 1024;
}

export async function chooseGroup(page: Page, name: string) {
  if (usesFilterSheet(page)) {
    await page.getByRole("radio", { name, exact: true }).check();
  } else {
    await page.getByRole("combobox", { name: "Группа мышц" }).selectOption({ label: name });
  }
}

export async function expectGroup(page: Page, name: string) {
  if (usesFilterSheet(page)) {
    await expect(page.getByRole("radio", { name, exact: true })).toBeChecked();
  } else {
    const group = page.getByRole("combobox", { name: "Группа мышц" });
    await expect(group.locator("option:checked")).toHaveText(name);
  }
}

export async function editFilters(page: Page, edit: () => Promise<void>) {
  const mobile = usesFilterSheet(page);
  if (mobile) await page.getByRole("button", { name: /^Фильтры/ }).click();
  await edit();
  if (mobile)
    await page
      .getByRole("dialog", { name: "Фильтры" })
      .getByRole("button", { name: "Применить" })
      .click();
}
