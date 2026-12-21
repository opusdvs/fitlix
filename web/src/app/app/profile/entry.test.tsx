import { renderToReadableStream } from "react-dom/server";
import { cookies } from "next/headers";
import { usePathname } from "next/navigation";
import { afterEach, expect, it, vi } from "vitest";
import DiaryLayout from "../layout";

vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: vi.fn() }));

afterEach(() => {
  vi.unstubAllGlobals();
});

it("streams placeholders while checking the session and keeps private data hidden on failure", async () => {
  vi.mocked(usePathname).mockReturnValue("/app/profile");
  vi.mocked(cookies).mockResolvedValue({
    get: (name: string) => (name === "__Host-fitlix_session" ? { value: "ABCDE2" } : undefined),
  } as Awaited<ReturnType<typeof cookies>>);
  const session = Promise.withResolvers<Response>();
  vi.stubGlobal("fetch", () => session.promise);
  const stream = await renderToReadableStream(
    <body>
      <DiaryLayout>private@example.com</DiaryLayout>
    </body>,
  );
  const response = new Response(stream).text();
  session.resolve(new Response(null, { status: 503 }));
  const html = await response;
  expect(html).toContain("Загрузка профиля");
  expect(html).toContain("Не удалось загрузить профиль");
  expect(html).toContain("Повторить");
  expect(html).toContain("На главную");
  expect(html).not.toContain("private@example.com");
});
