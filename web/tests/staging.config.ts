import { defineConfig } from "@playwright/test";

const origin = "https://staging.fitlix.ru";
const password = process.env.STAGING_PASSWORD;
if (!password) throw new Error("Для проверки staging нужен STAGING_PASSWORD");

export default defineConfig({
  testMatch: "health.spec.ts",
  forbidOnly: true,
  use: {
    baseURL: origin,
    httpCredentials: { origin, username: "staging", password },
  },
});
