import { Barbell, Bench, Crossbar, Guides, Rail, frame, pad, steel } from "./equipment";
import {
  arm,
  motion,
  plant,
  polar,
  reach,
  reflect,
  repeat,
  shift,
  type Point,
  type Pose,
} from "./pose";

function hackSquat(phase: number): Pose {
  const t = repeat(phase);
  const hip: Point = [123 + 31 * t, 132 + 41 * t];
  const shoulder = polar(hip, -127, 60);
  const handle = shift(shoulder, 12, -7);
  const sled = shift(shoulder, -16, 11);
  return {
    hip,
    shoulder,
    leg: plant(hip, [203, 174], -37),
    arm: { joint: polar(shoulder, 51, 33), end: handle },
    behind: (
      <>
        <Rail
          points={[
            [33, 222],
            [33, 36],
            [172, 222],
            [33, 222],
            [221, 222],
            [221, 168],
          ]}
          color={frame}
        />
        <Rail
          points={[
            [33, 36],
            [172, 222],
          ]}
          color={steel}
          width={4}
        />
        <Rail points={[sled, polar(sled, 53, 71)]} color={pad} width={16} />
        <Rail points={[sled, handle]} color={steel} width={9} />
        <Rail
          points={[
            [180, 211],
            [238, 167],
          ]}
          color={pad}
          width={13}
        />
      </>
    ),
    foreground: <Barbell at={shift(sled, 11, 16)} radius={18} />,
  };
}

function hipThrust(phase: number, smith: boolean): Pose {
  const t = repeat(phase);
  // On the Smith machine the shoulders roll on the bench while the
  // hips follow the fixed bar. With a free bar the shoulders stay put.
  const arc = polar([76, 145], 39 - 39 * t, 60);
  const hip: Point = smith ? [130, arc[1]] : arc;
  const shoulder: Point = [76 + hip[0] - arc[0], 145];
  const bar = shift(hip, 1, -11);
  const hands = reach(shoulder, bar, -1);
  return {
    hip,
    shoulder,
    headAngle: -53 - 19 * t,
    arm: hands,
    leg: plant(hip, [176, 218]),
    behind: (
      <>
        {smith && <Guides left={114} right={161} top={54} />}
        <Bench from={[32, 162]} to={[85, 162]} />
        <Barbell at={bar} far radius={20} />
      </>
    ),
    foreground: <Barbell at={bar} radius={22} />,
    transform: smith ? "translate(0 -10)" : "translate(0 -32)",
  };
}

function sumo(phase: number): Pose {
  const t = repeat(phase);
  const hip: Point = [128, 171 - 31 * t];
  const shoulder = shift(hip, 0, -36 - 24 * t);
  const leg = plant(shift(hip, 10, 0), [190, 218]);
  const hands = arm(shift(shoulder, 18, 0), 87, 87);
  return {
    hip,
    shoulder,
    frontView: true,
    arm: hands,
    farArm: reflect(hands),
    leg,
    farLeg: { ...reflect(leg), shoe: 0 },
    foreground: <Crossbar y={hands.end[1]} grip={hands.end[0] - 128} />,
  };
}

export const legs = {
  "Гакк-приседания в тренажёре": motion(
    "Атлет прижимает спину к подушке, сгибает ноги и выжимает каретку вверх по наклонным направляющим.",
    hackSquat,
    0.36,
  ),
  "Ягодичный мост в тренажёре Смита": motion(
    "Опираясь лопатками на скамью, атлет поднимает таз с грифом между направляющими и опускает его.",
    (p) => hipThrust(p, true),
    0.38,
  ),
  "Ягодичный мост со штангой": motion(
    "Атлет удерживает штангу на бёдрах и поднимает таз до одной линии с корпусом, сохраняя опору на скамью и стопы.",
    (p) => hipThrust(p, false),
    0.31,
  ),
  "Становая тяга сумо со штангой": motion(
    "Атлет широко ставит стопы, берёт гриф между коленями и выпрямляется со штангой. Затем возвращает её на пол.",
    sumo,
    0.08,
  ),
};
