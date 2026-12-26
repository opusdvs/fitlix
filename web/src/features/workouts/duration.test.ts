import { expect, it } from "vitest";
import { elapsedSeconds, elapsedClock, durationLabel, workoutInterval } from "./duration";

it("recomputes time including rest and background time from the original start", () => {
  const start = "2026-12-18T18:00:00+03:00";
  expect(elapsedClock(elapsedSeconds(start, Date.parse("2026-12-18T15:12:18Z")))).toBe("00:12:18");
  expect(elapsedClock(elapsedSeconds(start, Date.parse("2026-12-18T15:45:00Z")))).toBe("00:45:00");
  expect(elapsedSeconds(start, Date.parse("2026-12-18T14:59:59Z"))).toBe(0);
  expect(elapsedClock(90061)).toBe("25:01:01");
});

it("keeps the original offset across midnight and distinguishes short and unknown durations", () => {
  expect(workoutInterval("2026-12-18T23:40:00+05:45", 2700)).toBe("23:40–00:25");
  expect(durationLabel(2700)).toBe("45 мин");
  expect(durationLabel(3661)).toBe("1 ч 1 мин");
  expect(durationLabel(3600)).toBe("1 ч");
  expect(durationLabel(32)).toBe("32 с");
  expect(durationLabel(0)).toBe("0 с");
  expect(durationLabel(undefined)).toBe("Не указана");
});
