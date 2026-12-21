import { afterEach, expect, it, vi } from "vitest";
import { readActiveWorkout, readWorkout, type ActiveWorkout } from "./api";

const active: ActiveWorkout = {
  id: "42",
  status: "active",
  version: 1,
  name: "",
  notes: "",
  date: "2026-03-19",
  startedAt: "2026-03-19T13:00:00Z",
  exercises: [],
};

afterEach(() => vi.unstubAllGlobals());

it("finds the active workout without an ID while protecting drafts of another workout", async () => {
  vi.stubGlobal("fetch", async () => Response.json(active));
  expect(await readActiveWorkout()).toEqual(active);
  expect(await readWorkout("41")).toBe("missing");
});

it("distinguishes an empty account from a failed check", async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(Response.json({ ...active, id: "" }))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(new Response(null, { status: 401 }));
  vi.stubGlobal("fetch", request);
  expect(await readActiveWorkout()).toBe("missing");
  expect(await readActiveWorkout()).toBe("unavailable");
  expect(await readActiveWorkout()).toBe("unavailable");
  expect(await readActiveWorkout()).toBe("unauthorized");
});
