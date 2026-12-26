import { expect, it } from "vitest";
import { afterSetMark, extendRest, finishRest, remainingSeconds, togglePause } from "./rest";

const target = { workoutId: "workout", blockId: "press", setId: "one" };

it("finishes once at the updated deadline and ignores a skipped or superseded rest", () => {
  const start = afterSetMark(null, target, false, true, 60, 0)!;
  const paused = togglePause(start, 18_000)!;
  expect(finishRest(paused, paused, 70_000)).toBe(paused);
  const resumed = togglePause(extendRest(paused, 75_000)!, 80_000)!;
  expect(finishRest(resumed, start, 81_000)).toBe(resumed);
  expect(finishRest(resumed, resumed, 151_999)).toBe(resumed);
  const finished = finishRest(resumed, resumed, 152_000)!;
  expect(finished.finished).toBe(true);
  expect(finishRest(finished, resumed, 155_000)).toBe(finished);
  expect(finishRest(finished, finished, 155_000)).toBe(finished);
  expect(finishRest(null, resumed, 155_000)).toBeNull();
});

it("keeps the remaining time on pause while adding 30 seconds", () => {
  const start = afterSetMark(null, target, false, true, 60, 0)!;
  const paused = togglePause(start, 18_000)!;
  expect(remainingSeconds(paused, 49_000)).toBe(42);
  const extended = extendRest(paused, 50_000)!;
  expect(remainingSeconds(extended, 60_000)).toBe(72);
  const resumed = togglePause(extended, 60_000)!;
  expect(remainingSeconds(resumed, 131_999)).toBe(1);
  expect(remainingSeconds(resumed, 132_000)).toBe(0);
  expect(extendRest(resumed, 132_000)).toBeNull();
});

it("starts the chosen rest only on a new mark and cancels it when that mark is removed", () => {
  const started = afterSetMark(null, target, false, true, 90, 1000);
  expect(remainingSeconds(started!, 1000)).toBe(90);
  expect(remainingSeconds(started!, 51_100)).toBe(40);
  expect(remainingSeconds(started!, 95_000)).toBe(0);
  expect(afterSetMark(started, target, true, true, 90, 2000)).toBe(started);
  expect(afterSetMark(started, target, true, false, 90, 2000)).toBeNull();
  expect(afterSetMark(null, target, false, true, null, 1000)).toBeNull();
});

it("replaces a paused timer for a new set and ignores removal of an earlier mark", () => {
  const first = afterSetMark(null, target, false, true, 60, 0)!;
  const next = { ...target, setId: "two" };
  const second = afterSetMark(togglePause(first, 10_000), next, false, true, 90, 15_000);
  expect(remainingSeconds(second!, 17_000)).toBe(88);
  expect(afterSetMark(second, target, true, false, 90, 18_000)).toBe(second);
  expect(afterSetMark(second, next, true, false, 90, 19_000)).toBeNull();
});
