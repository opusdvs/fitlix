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
  expect(previews).toHaveLength(73);
  expect(new Set(previews).size).toBe(previews.length);
  expect(previews.join("")).not.toMatch(/NaN|Infinity|undefined/);
});

it.each([...motions])("animates %s continuously through the loop boundary", (name, motion) => {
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
  if (name === "Планка") {
    expect(movement).toBeGreaterThan(0);
    expect(movement).toBeLessThan(4);
  } else expect(movement).toBeGreaterThan(10);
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

it.each(["Жим штанги лёжа", "Приседания со штангой на плечах"])(
  "holds the lowest position for a second only in the paused version of %s",
  (name) => {
    const regular = motions.get(name)!;
    const paused = motions.get(`${name} с паузой`)!;
    const bottom = regular.pose(0.5).arm.end;
    for (const ms of [-500, 0, 500]) {
      expect(paused.pose(0.5 + ms / paused.duration).arm.end).toEqual(bottom);
    }
    expect(regular.pose(0.5 + 500 / regular.duration).arm.end).not.toEqual(bottom);
    expect(paused.pose(0).arm.end).toEqual(regular.pose(0).arm.end);
  },
);

it.each([...motions].filter(([name]) => name.includes("Смит")))(
  "moves the bar strictly along the vertical guides in %s",
  (_, motion) => {
    const start = motion.pose(0).arm.end;
    expect(Math.abs(motion.pose(0.5).arm.end[1] - start[1])).toBeGreaterThan(30);
    for (const phase of [0.12, 0.25, 0.38, 0.5]) {
      expect(motion.pose(phase).arm.end[0]).toBe(start[0]);
    }
  },
);

it.each([...motions].filter(([name]) => name.startsWith("Жим лёжа") && name.endsWith("в Смите")))(
  "straightens the near arm at the top of %s",
  (_, motion) => {
    const { shoulder, arm } = motion.pose(0);
    const extended = length(shoulder, arm.joint) + length(arm.joint, arm.end);
    expect(extended).toBeCloseTo(length(shoulder, arm.end), 1);
  },
);
