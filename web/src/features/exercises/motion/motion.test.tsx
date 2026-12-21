import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { motions } from "./index";
import { Figure } from "./figure";
import { length, type Pose } from "./pose";

function joints({ hip, shoulder, arm, leg, farArm, farLeg }: Pose) {
  return [
    hip,
    shoulder,
    arm.joint,
    arm.end,
    leg.joint,
    leg.end,
    ...(farArm ? [farArm.joint, farArm.end] : []),
    ...(farLeg ? [farLeg.joint, farLeg.end] : []),
  ];
}

it("provides a distinct static preview for every exercise", () => {
  const previews = Array.from(motions.values(), ({ pose, preview }) =>
    renderToStaticMarkup(<Figure pose={pose(preview)} />),
  );
  expect(previews).toHaveLength(42);
  expect(new Set(previews).size).toBe(previews.length);
  expect(previews.join("")).not.toMatch(/NaN|Infinity|undefined/);
});

it.each([...motions])("animates %s continuously through the loop boundary", (_, motion) => {
  const start = joints(motion.pose(0));
  let previous = start;
  let movement = 0;
  let step = 0;
  for (let i = 1; i <= 200; i++) {
    const current = joints(motion.pose(i / 200));
    current.forEach((point, index) => {
      movement = Math.max(movement, length(point, start[index]));
      step = Math.max(step, length(point, previous[index]));
    });
    previous = current;
  }
  expect(movement).toBeGreaterThan(10);
  expect(step).toBeLessThan(8);
  expect(previous).toEqual(start);
});

it("keeps the appropriate foot planted during each lunge", () => {
  const forward = motions.get("Выпады вперёд")!;
  const reverse = motions.get("Выпады назад")!;
  expect(forward.pose(0.5).leg.end[0]).toBeGreaterThan(forward.pose(0).leg.end[0]);
  expect(reverse.pose(0.5).farLeg!.end[0]).toBeLessThan(reverse.pose(0).farLeg!.end[0]);
  expect(reverse.pose(0.5).leg.end).toEqual(reverse.pose(0).leg.end);
});
