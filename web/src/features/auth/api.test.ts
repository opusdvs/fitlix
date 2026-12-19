import { afterEach, expect, it, vi } from "vitest";
import { submit } from "./api";

afterEach(() => {
  vi.unstubAllGlobals();
});

it.each([
  [null, 60],
  ["-5", 60],
  ["0", 60],
  ["2.5", 60],
  ["invalid", 60],
  ["37", 37],
  ["3600", 3600],
] as const)("handles Retry-After %s for a rate-limited code request", async (header, expected) => {
  const headers = new Headers();
  if (header !== null) headers.set("Retry-After", header);
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 429, headers })));
  await expect(submit("/api/v1/auth/codes", { email: "alex@example.com" })).resolves.toEqual({
    code: "rate_limited",
    retryAfter: expected,
  });
});
