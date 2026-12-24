import { expect, type Page } from "@playwright/test";

export async function expectFeedbackLink(page: Page) {
  const link = page.getByRole("link", { name: /Обратная связь/ });
  const address = "ktp211zdv@yandex.ru";
  await expect(link).toBeVisible();
  await expect(link).toContainText(address);
  await expect(link).toHaveAttribute(
    "href",
    `mailto:${address}?subject=${encodeURIComponent("Отзыв о Fitlix")}`,
  );
  return link;
}
