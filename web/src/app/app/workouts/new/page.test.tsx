import { renderToStaticMarkup } from "react-dom/server";
import { cookies } from "next/headers";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SessionSync } from "../../../../features/auth/session-sync";
import { WorkoutProvider } from "../../../../features/workouts/workout";
import NewWorkout from "./page";

vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/app/workouts/new",
  useRouter: () => ({}),
  redirect: (url: string) => {
    throw new Error("Redirect " + url);
  },
}));

const fetcher = vi.fn();
const csrfToken = "a".repeat(43);

beforeEach(() => {
  vi.stubEnv("API_ORIGIN", "http://api:8080");
  vi.mocked(cookies).mockResolvedValue({
    get: (name: string) => (name === "__Host-fitlix_session" ? { value: "ABCDE2" } : undefined),
  } as Awaited<ReturnType<typeof cookies>>);
  fetcher.mockResolvedValueOnce(
    Response.json({ userId: "1", email: "athlete@example.com", name: null, csrfToken }),
  );
  vi.stubGlobal("fetch", fetcher);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  fetcher.mockReset();
});

async function renderWorkout(response: Response) {
  fetcher.mockResolvedValueOnce(response);
  const page = await NewWorkout();
  return renderToStaticMarkup(
    <SessionSync sessionKey={page.props.sessionKey}>
      <WorkoutProvider csrfToken={csrfToken}>{page}</WorkoutProvider>
    </SessionSync>,
  );
}

it("only reads the active workout on direct entry", async () => {
  const html = await renderWorkout(new Response(null, { status: 204 }));
  expect(html).toContain("Начать тренировку");
  expect(html).not.toContain("Активная тренировка");
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(fetcher).toHaveBeenLastCalledWith(
    "http://api:8080/api/v1/workouts/active",
    expect.objectContaining({
      headers: { Cookie: "__Host-fitlix_session=ABCDE2" },
      cache: "no-store",
      redirect: "error",
    }),
  );
});

it("renders the original local date and time even across midnight UTC", async () => {
  const html = await renderWorkout(
    Response.json({
      id: "1",
      status: "active",
      date: "2027-01-01",
      startedAt: "2027-01-01T00:15:00+05:45",
    }),
  );
  expect(html).toContain("Активная тренировка");
  expect(html).toContain("1 января 2027");
  expect(html).toContain("00:15");
  expect(html).not.toContain("Начать тренировку");
  expect(html).toContain("Открыть каталог");
});

it("redirects if the session expired before loading the workout", async () => {
  await expect(renderWorkout(new Response(null, { status: 401 }))).rejects.toThrow(
    "Redirect /login",
  );
});

it.each([
  new Response(null, { status: 503 }),
  Response.json({ id: "1", status: "active", date: "2027-01-01", startedAt: "bad" }),
])("sends unavailable and invalid responses to the retry boundary", async (response) => {
  await expect(renderWorkout(response)).rejects.toThrow(/workout/);
});
