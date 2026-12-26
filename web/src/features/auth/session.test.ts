import { hash } from "node:crypto";
import { cookies } from "next/headers";
import { afterEach, expect, it, vi } from "vitest";
import { readSession, requireSession } from "./session";
import { serverClockOffset } from "./fetch-session";

vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error("Redirect " + url);
  },
}));

function givenSession(token: string) {
  vi.stubEnv("API_ORIGIN", "http://api:8080");
  vi.mocked(cookies).mockResolvedValue({
    get: (name: string) => (name === "__Host-fitlix_session" ? { value: token } : undefined),
  } as Awaited<ReturnType<typeof cookies>>);
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const session = {
  userId: "12",
  email: "athlete@example.com",
  name: "Иван",
  csrfToken: "a".repeat(43),
};

it("uses the HTTP date to compensate for a fast device clock", async () => {
  givenSession("ABCDE2");
  const date = "Fri, 18 Dec 2026 15:45:00 GMT";
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(Response.json(session, { headers: { Date: date } })),
  );
  const { serverTime } = await requireSession();
  expect(serverClockOffset(serverTime, Date.parse(date) + 300_000)).toBe(-300_000);
  expect(serverClockOffset(serverTime, Date.parse(date) + 900)).toBe(0);
  expect(serverClockOffset(undefined, Date.now())).toBe(0);
});

it("forwards just the session cookie to the internal API without shared caching", async () => {
  givenSession("ABCDE2");
  const fetcher = vi.fn().mockResolvedValue(Response.json(session));
  vi.stubGlobal("fetch", fetcher);
  expect(await requireSession()).toEqual({
    ...session,
    sessionKey: hash("sha256", session.csrfToken),
  });
  expect(fetcher).toHaveBeenCalledWith(
    "http://api:8080/api/v1/auth/session",
    expect.objectContaining({
      headers: { Cookie: "__Host-fitlix_session=ABCDE2" },
      cache: "no-store",
      redirect: "error",
    }),
  );
});

it("accepts an unnamed account and rejects incomplete profile or CSRF data", async () => {
  givenSession("ABC");
  const unnamed = { ...session, name: null };
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(Response.json(unnamed))
      .mockResolvedValueOnce(Response.json({ ...session, name: 1 }))
      .mockResolvedValueOnce(Response.json({ ...session, email: null }))
      .mockResolvedValueOnce(Response.json({ ...session, csrfToken: "" })),
  );
  expect(await requireSession()).toEqual({
    ...unnamed,
    sessionKey: hash("sha256", unnamed.csrfToken),
  });
  expect(await readSession()).toBe("unavailable");
  expect(await readSession()).toBe("unavailable");
  expect(await readSession()).toBe("unavailable");
});

it.each(["", "ABC; other=XYZ", "ABC\nheader"])(
  "rejects malformed or absent cookies locally",
  async (token) => {
    givenSession(token);
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    await expect(requireSession()).rejects.toThrow("Redirect /login");
    expect(fetcher).not.toHaveBeenCalled();
  },
);

it("redirects only for an invalid session, keeps the cookie on API failure", async () => {
  givenSession("ABC");
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(Response.json({ userId: 0 }))
      .mockRejectedValueOnce(new Error("offline")),
  );
  await expect(requireSession()).rejects.toThrow("Redirect /login");
  await expect(requireSession()).rejects.toThrow("Session service unavailable");
  expect(await readSession()).toBe("unavailable");
  expect(await readSession()).toBe("unavailable");
});
