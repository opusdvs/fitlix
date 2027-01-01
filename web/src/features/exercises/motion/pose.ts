import type { ReactNode } from "react";

export type Point = [number, number];
export type Limb = { joint: Point; end: Point };
export type Leg = Limb & { shoe: number };
export type Pose = {
  hip: Point;
  shoulder: Point;
  arm: Limb;
  leg: Leg;
  farArm?: Limb;
  farLeg?: Leg;
  frontView?: boolean;
  swimming?: boolean;
  headAngle?: number;
  behind?: ReactNode;
  foreground?: ReactNode;
  floor?: number | null;
  transform?: string;
};

export type Motion = {
  description: string;
  duration: number;
  preview: number;
  pose: (phase: number) => Pose;
};

// Server and browser trig functions can disagree in the last decimal places.
// Keep SVG coordinates deterministic for hydration.
export const round = (n: number) => Math.round(n * 1000) / 1000;
export const turn = 2 * Math.PI;
export const repeat = (phase: number) =>
  Math.round((1 - Math.cos(turn * phase)) * 500000) / 1000000;
export const shift = ([x, y]: Point, dx: number, dy: number): Point => [
  round(x + dx),
  round(y + dy),
];
export const angle = (a: Point, b: Point) => (Math.atan2(b[1] - a[1], b[0] - a[0]) * 360) / turn;
export const length = (a: Point, b: Point) => Math.hypot(b[0] - a[0], b[1] - a[1]);

// Angles in the drawing plane, clockwise from the positive x axis.
export function polar(origin: Point, degrees: number, radius: number): Point {
  const theta = (degrees / 360) * turn;
  return shift(origin, Math.cos(theta) * radius, Math.sin(theta) * radius);
}

export function arm(start: Point, upper: number, lower: number): Limb {
  const joint = polar(start, upper, 33);
  return { joint, end: polar(joint, lower, 32) };
}

export function leg(start: Point, thigh: number, shin: number, shoe = 0): Leg {
  const joint = polar(start, thigh, 48);
  return { joint, end: polar(joint, shin, 46), shoe };
}

// Solve for a knee or elbow when the foot or hand is constrained to a support.
function hinge(start: Point, end: Point, a: number, b: number, bend: number): Limb {
  const distance = Math.max(0.001, length(start, end));
  const cosine = (a * a + distance * distance - b * b) / (2 * a * distance);
  const delta = (Math.acos(Math.max(-1, Math.min(1, cosine))) * 360) / turn;
  return { joint: polar(start, angle(start, end) + bend * delta, a), end };
}

export function reach(shoulder: Point, hand: Point, bend = 1): Limb {
  return hinge(shoulder, hand, 33, 32, bend);
}

export function plant(hip: Point, ankle: Point, shoe = 0, bend = -1): Leg {
  return { ...hinge(hip, ankle, 48, 46, bend), shoe };
}

export function offset(limb: Limb, x: number, y: number): Limb {
  return { joint: shift(limb.joint, x, y), end: shift(limb.end, x, y) };
}

export function motion(
  description: string,
  pose: Motion["pose"],
  preview = 0.5,
  duration = 3400,
): Motion {
  return { description, pose, preview, duration };
}

// The front view projects the thighs toward the viewer when seated.
export function front(hipY: number, seated = false) {
  const hip: Point = [128, hipY];
  const shoulder = shift(hip, 0, -60);
  const legs = (side: number) => {
    const end = shift(hip, side * 27, seated ? 59 : 92);
    return { joint: shift(hip, side * 25, seated ? 13.1 : 47), end, shoe: 0 };
  };
  return { hip, shoulder, frontView: true, leg: legs(1), farLeg: legs(-1) };
}

export function reflect({ joint, end }: Limb): Limb {
  return { joint: [256 - joint[0], joint[1]], end: [256 - end[0], end[1]] };
}
