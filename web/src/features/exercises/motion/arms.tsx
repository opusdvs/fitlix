import { Barbell, Bench, Cable, Dumbbell, Rail, frame, pad, steel } from "./equipment";
import {
  arm,
  leg,
  motion,
  plant,
  polar,
  reach,
  repeat,
  shift,
  type Point,
  type Pose,
} from "./pose";

function barCurl(phase: number, preacher: boolean): Pose {
  const t = repeat(phase);
  const hip: Point = preacher ? [79, 157] : [108, 124];
  const shoulder = polar(hip, preacher ? -71 : -90, 60);
  const hands = preacher ? arm(shoulder, 40, 36 - 119 * t) : arm(shoulder, 85, 76 - 136 * t);
  return {
    hip,
    shoulder,
    arm: hands,
    leg: preacher ? plant(hip, [143, 218]) : leg(hip, 90, 90),
    behind: (
      <>
        {preacher && (
          <>
            <Bench from={[55, 175]} to={[99, 175]} />
            <Rail
              points={[
                [117, 224],
                [117, 126],
              ]}
              color={frame}
            />
            <Rail
              points={[
                [99, 112],
                [143, 149],
              ]}
              color={pad}
              width={15}
            />
          </>
        )}
        <Barbell at={hands.end} far radius={15} />
      </>
    ),
    foreground: <Barbell at={hands.end} radius={15} />,
  };
}

function concentrated(phase: number): Pose {
  const hip: Point = [96, 159];
  const shoulder = polar(hip, -60, 60);
  const joint: Point = [140, 134];
  const hand = polar(joint, 73 - 140 * repeat(phase), 32);
  return {
    hip,
    shoulder,
    leg: plant(hip, [118, 218]),
    farLeg: plant(shift(hip, 9, -3), [165, 215]),
    arm: { joint, end: hand },
    farArm: reach(shift(shoulder, 9, -3), [148, 152]),
    behind: <Bench from={[57, 176]} to={[111, 176]} />,
    foreground: <Dumbbell at={hand} tilt={-10} />,
  };
}

function hammer(phase: number): Pose {
  const t = repeat(phase);
  const hip: Point = [110, 124];
  const shoulder: Point = [110, 64];
  const hands = arm(shoulder, 90, 83 - 130 * t);
  const farArm = arm(shift(shoulder, 9, -3), 68, 61 - 120 * t);
  return {
    hip,
    shoulder,
    arm: hands,
    farArm,
    leg: leg(hip, 90, 90),
    behind: <Dumbbell at={farArm.end} tilt={-29 - 120 * t} />,
    foreground: <Dumbbell at={hands.end} tilt={-7 - 130 * t} />,
  };
}

function ropeExtension(phase: number, overhead: boolean): Pose {
  const t = repeat(phase);
  const hip: Point = overhead ? [138, 129] : [80, 127];
  const shoulder = polar(hip, overhead ? -76 : -80, 60);
  const hands = overhead ? arm(shoulder, -109, -226 + 130 * t) : arm(shoulder, 88, -18 + 109 * t);
  const farHand = shift(hands.end, 14 + 5 * t, -3);
  const fork = shift(hands.end, overhead ? -19 : 15, overhead ? 11 : -21);
  return {
    hip,
    shoulder,
    arm: hands,
    farArm: reach(shift(shoulder, 9, -3), farHand, overhead ? -1 : 1),
    leg: plant(hip, [hip[0] - 12, 218]),
    farLeg: plant(shift(hip, 9, -3), [hip[0] + 28, 215]),
    behind: (
      <Cable
        x={overhead ? 33 : 222}
        pulley={overhead ? [50, 205] : [179, 30]}
        to={fork}
        lift={51 * t}
      />
    ),
    foreground: (
      <>
        <Rail points={[hands.end, fork, farHand]} color={steel} width={5} />
        <circle cx={hands.end[0]} cy={hands.end[1]} r="6" fill={pad} />
        <circle cx={farHand[0]} cy={farHand[1]} r="6" fill={pad} />
      </>
    ),
  };
}

export const arms = {
  "Сгибание рук со штангой": motion(
    "Стоя, атлет сгибает руки со штангой, удерживая локти у корпуса, и опускает гриф к бёдрам.",
    (p) => barCurl(p, false),
    0.27,
  ),
  "Концентрированное сгибание руки с гантелью": motion(
    "Сидя на скамье, атлет упирает локоть во внутреннюю сторону бедра и поднимает гантель к плечу.",
    concentrated,
    0.27,
  ),
  "Сгибание рук с гантелями молотковым хватом": motion(
    "Атлет поднимает гантели к плечам и опускает их, сохраняя ладони обращёнными друг к другу.",
    hammer,
    0.31,
  ),
  "Сгибание рук со штангой на скамье Скотта": motion(
    "Атлет опирается плечами на наклонную подушку скамьи Скотта, сгибает руки со штангой и опускает её.",
    (p) => barCurl(p, true),
    0.27,
  ),
  "Разгибание рук из-за головы в нижнем блоке": motion(
    "Стоя спиной к нижнему блоку, атлет разгибает руки над головой, затем сгибает локти и опускает канат за голову.",
    (p) => ropeExtension(p, true),
    0.21,
  ),
  "Разгибание рук в верхнем блоке с канатом": motion(
    "Прижав локти к бокам, атлет разгибает руки с канатом вниз, слегка разводит его концы и возвращает их вверх.",
    (p) => ropeExtension(p, false),
    0.34,
  ),
};
