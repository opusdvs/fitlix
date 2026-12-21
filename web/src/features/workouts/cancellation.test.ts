import { afterEach, expect, it, vi } from "vitest";
import { cancelWorkout, type ActiveWorkout } from "./api";
import { cancellationWarning } from "./details";

const active: ActiveWorkout = {
  id: "42",
  status: "active",
  version: 3,
  name: "",
  notes: "",
  date: "2026-03-19",
  startedAt: "2026-03-19T13:00:00Z",
  exercises: [],
};

afterEach(() => vi.unstubAllGlobals());

it("describes the original plan, including an unnamed one, in the cancellation warning", () => {
  expect(cancellationWarning({ name: "Грудь и кардио", date: "2026-12-21" })).toBe(
    "Введённые результаты будут удалены. План «Грудь и кардио» вернётся в календарь на 21 декабря.",
  );
  expect(cancellationWarning({ name: " ", date: "2024-02-29" })).toBe(
    "Введённые результаты будут удалены. План «Без названия» вернётся в календарь на 29 февраля.",
  );
  expect(cancellationWarning(undefined)).toBe(
    "Введённые результаты будут удалены. Восстановить их не получится.",
  );
});

it("cancels just the confirmed version without submitting any draft fields", async () => {
  const request = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", request);
  expect(await cancelWorkout(active, "token")).toEqual({ id: "42" });
  expect(request).toHaveBeenCalledExactlyOnceWith(
    "/api/v1/workouts/42/cancellation",
    expect.objectContaining({
      method: "PUT",
      body: '{"version":3}',
      headers: expect.objectContaining({ "X-CSRF-Token": "token" }),
    }),
  );
});

it("checks for a lost response without cancelling a replacement workout", async () => {
  const request = vi
    .fn()
    .mockRejectedValueOnce(new Error("lost"))
    .mockResolvedValueOnce(Response.json({ ...active, id: "43" }));
  vi.stubGlobal("fetch", request);
  expect(await cancelWorkout(active, "token")).toEqual({ id: "42" });
  expect(request).toHaveBeenCalledTimes(2);
  expect(request).toHaveBeenLastCalledWith("/api/v1/workouts/active", expect.anything());
});

it("keeps an active workout after a failed cancellation and reports concurrent edits", async () => {
  const updated = { ...active, version: 4, notes: "Другая запись" };
  const request = vi
    .fn()
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(Response.json(active))
    .mockResolvedValueOnce(Response.json({ code: "unavailable" }, { status: 503 }))
    .mockResolvedValueOnce(
      Response.json({ code: "workout_conflict", workout: updated }, { status: 409 }),
    );
  vi.stubGlobal("fetch", request);
  expect(await cancelWorkout(active, "token")).toBe("unavailable");
  expect(await cancelWorkout(active, "token")).toBe("unavailable");
  expect(await cancelWorkout(active, "token")).toEqual({ conflict: updated });
});
