import { randomUUID } from "node:crypto";
import { expect, type Browser, type Page } from "@playwright/test";

export const testOptions = {
  baseURL: process.env.FITLIX_TEST_URL,
  ignoreHTTPSErrors: process.env.FITLIX_TEST_LOCAL_TLS === "1",
};

export function newAddress() {
  return `test-${randomUUID()}@example.com`;
}

export async function checkPublicEntry(page: Page, accountEmail: string) {
  const response = await page.goto("/");
  await expect(page).toHaveURL("/");
  expect(response?.status()).toBe(200);
  expect(response?.headers()["cache-control"]).toContain("no-store");
  const html = await response!.text();
  expect(html).not.toContain(accountEmail);
  expect(html).not.toContain("Мой дневник");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Дневник тренировок");
  await page.getByRole("link", { name: "Войти или зарегистрироваться" }).click();
  await expect(page).toHaveURL("/login");
  await expect(page.getByLabel("Электронная почта")).toHaveValue("");
}

export async function readCode(email: string, purpose: "login" | "deletion" = "login") {
  const url = process.env.FITLIX_MAIL_URL ?? "http://127.0.0.1:8025";
  const response = await fetch(url + "/api/v1/messages");
  expect(response.ok).toBe(true);
  const { messages }: { messages: { To: { Address: string }[]; Snippet: string }[] } =
    await response.json();
  const pattern =
    purpose === "login"
      ? /Код для входа в Fitlix: ([0-9]{6})\b/
      : /Код для удаления аккаунта Fitlix: ([0-9]{6})\b/;
  const mail = messages.find(
    (m) => m.To.some((to) => to.Address === email) && pattern.test(m.Snippet),
  );
  const code = mail?.Snippet.match(pattern)?.[1];
  if (!code) throw new Error("Missing code in Mailpit");
  return code;
}

export async function authenticate(page: Page, email = newAddress()) {
  const headers = { Origin: new URL(testOptions.baseURL!).origin };
  const sent = await page.request.post("/api/v1/auth/codes", { headers, data: { email } });
  expect(sent.status()).toBe(204);
  const session = await page.request.post("/api/v1/auth/sessions", {
    headers,
    data: { email, code: await readCode(email) },
  });
  expect(session.status()).toBe(204);
}

// Read-only tests can reuse a login across isolated contexts without spending
// one email request per viewport or scenario against the shared CI IP limit.
export async function testAccount(browser: Browser) {
  const page = await browser.newPage(testOptions);
  try {
    const email = newAddress();
    await authenticate(page, email);
    return { email, cookies: await page.context().cookies() };
  } finally {
    await page.close();
  }
}
