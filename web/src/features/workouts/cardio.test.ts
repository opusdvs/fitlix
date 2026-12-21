import { displayValue, parseValue } from "./metrics";
import { expect, it } from "vitest";
import { validCardio } from "./cardio";

it("keeps whole minutes and converts decimal kilometers to exact meters", () => {
  expect(parseValue("durationMinutes", "")).toBeNull();
  expect(parseValue("durationMinutes", "1")).toBe(1);
  expect(parseValue("distanceMeters", "")).toBeNull();
  expect(parseValue("distanceMeters", "0,001")).toBe(1);
  expect(parseValue("distanceMeters", "3.025")).toBe(3025);
  expect(parseValue("distanceMeters", "3,2")).toBe(3200);
  expect(displayValue("distanceMeters", 3025)).toBe("3,025");
  for (const raw of ["0", "-1", "1,5", "1.5", "2e1", "2147483648"]) {
    expect(parseValue("durationMinutes", raw)).toBe(raw);
  }
  for (const raw of ["0", "0,000", "-1", "3,", "1.2345", "2147483.648"]) {
    expect(parseValue("distanceMeters", raw)).toBe(raw);
  }
  const timeOnly = { durationMinutes: 1, distanceMeters: null, completed: true };
  expect(validCardio(timeOnly)).toBe(true);
  expect(validCardio({ ...timeOnly, durationMinutes: null })).toBe(false);
  expect(validCardio({ ...timeOnly, distanceMeters: "3," })).toBe(false);
});
