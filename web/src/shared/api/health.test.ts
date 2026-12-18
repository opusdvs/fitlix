import { afterEach, expect, it, vi } from "vitest";
import { checkHealth } from "./health";

afterEach(() => {
  vi.unstubAllGlobals();
});

it.each([
  [200, "ok", "ok"],
  [503, "unavailable", "unavailable"],
  [503, "ok", "unreachable"],
  [500, "unavailable", "unreachable"],
  [200, "unknown", "unreachable"],
])("handles %i with status %s", async (status, value, expected) => {
  const request = vi.fn().mockResolvedValue(Response.json({ status: value }, { status }));
  vi.stubGlobal("fetch", request);
  expect(await checkHealth("http://api:8080")).toBe(expected);
  expect(request).toHaveBeenCalledWith(
    "http://api:8080/api/v1/health",
    expect.objectContaining({ cache: "no-store" }),
  );
});

it("uses the relative URL and handles a network error", async () => {
  const request = vi.fn().mockRejectedValue(new Error("offline"));
  vi.stubGlobal("fetch", request);
  expect(await checkHealth()).toBe("unreachable");
  expect(request).toHaveBeenCalledWith("/api/v1/health", expect.anything());
});

it("handles an HTML error from the proxy", async () => {
  vi.stubGlobal("fetch", async () => new Response("<html>", { status: 502 }));
  expect(await checkHealth()).toBe("unreachable");
});
