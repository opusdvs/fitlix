import { Barbell, Cable, Dumbbell, Rail, frame, pad, steel } from "./equipment";
import {
  arm,
  front,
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

export function backExtension(phase: number, load?: "plate" | "bar"): Pose {
  const hip: Point = [118, 138];
  const angle = -40 + (load === "bar" ? 43 : 76) * repeat(phase);
  const shoulder = polar(hip, angle, 60);
  const plate = polar(shoulder, angle - 35, 29);
  const hands =
    load === "bar"
      ? arm(shoulder, 90, 90)
      : load === "plate"
        ? reach(shoulder, plate, -1)
        : arm(shoulder, 145 + 76 * repeat(phase), -24 + 76 * repeat(phase));
  return {
    hip,
    shoulder,
    leg: leg(hip, 140, 140, 47),
    arm: hands,
    behind: (
      <>
        {load === "bar" && <Barbell at={hands.end} far radius={17} />}
        <Rail
          points={[
            [28, 223],
            [184, 223],
            [108, 160],
            [42, 212],
          ]}
          color={frame}
        />
        <Rail
          points={[
            [95, 174],
            [122, 152],
          ]}
          width={15}
          color={pad}
        />
        <Rail
          points={[
            [32, 196],
            [54, 221],
          ]}
          color={pad}
        />
      </>
    ),
    foreground: (
      <>
        <circle cx="57" cy="182" r="11" fill={steel} />
        {load === "bar" && <Barbell at={hands.end} radius={17} />}
        {load === "plate" && (
          <g transform={`translate(${plate})`}>
            <circle r="14" fill={pad} />
            <circle r="9" stroke={steel} strokeWidth="2" fill="none" />
            <circle r="4" fill="#bcf974" />
          </g>
        )}
      </>
    ),
    transform: "translate(0 -19)",
  };
}

function tBarRow(phase: number): Pose {
  const hip: Point = [94, 139];
  const shoulder = polar(hip, -28, 60);
  const pivot: Point = [26, 222];
  const tilt = -21 - 18 * repeat(phase);
  const handle = polar(pivot, tilt, 129);
  const hand = shift(handle, -4, -7);
  const plate = polar(pivot, tilt, 153);
  return {
    hip,
    shoulder,
    arm: reach(shoulder, hand),
    leg: plant(hip, [111, 218]),
    behind: (
      <>
        <Rail
          points={[
            [11, 224],
            [42, 224],
          ]}
        />
        <Rail points={[pivot, polar(pivot, tilt, 168)]} width={8} />
        <circle cx={pivot[0]} cy={pivot[1]} r="7" fill={pad} />
      </>
    ),
    foreground: (
      <>
        <Rail points={[shift(hand, -10, 2), shift(hand, 15, -3)]} color={pad} width={6} />
        <Rail points={[handle, hand]} width={5} />
        <g transform={`translate(${plate}) rotate(${tilt})`}>
          <rect x="-7" y="-25" width="14" height="50" rx="4" fill={pad} />
          <path d="M1 -20v40" stroke={steel} strokeWidth="3" />
        </g>
      </>
    ),
  };
}

function cableRow(phase: number): Pose {
  const t = repeat(phase);
  const hip: Point = [79, 137];
  const shoulder = polar(hip, -28, 60);
  const hand = shift(shoulder, 27 - 57 * t, 58 - 35 * t);
  return {
    hip,
    shoulder,
    leg: plant(hip, [60, 218]),
    farLeg: plant(shift(hip, 9, -3), [125, 215]),
    arm: reach(shoulder, hand),
    farArm: reach(shift(shoulder, 9, -3), [133, 165]),
    behind: <Cable x={222} pulley={[202, 200]} to={hand} lift={61 * t} />,
    foreground: <Rail points={[shift(hand, 3, -7), shift(hand, -3, 7)]} color={pad} width={6} />,
  };
}

function pullover(phase: number): Pose {
  const t = repeat(phase);
  const hip: Point = [71, 130];
  const shoulder = polar(hip, -68, 60);
  const hands = arm(shoulder, -32 + 135 * t, -20 + 135 * t);
  const end = hands.end;
  const fork = shift(end, 19, -15);
  return {
    hip,
    shoulder,
    leg: plant(hip, [82, 218]),
    arm: hands,
    behind: <Cable x={222} pulley={[196, 24]} to={fork} lift={74 * t} />,
    foreground: <Rail points={[end, fork, shift(end, 12, -3)]} width={5} color={pad} />,
  };
}

function raise(phase: number, load: "bell" | "cable" | "rear"): Pose {
  const t = repeat(phase);
  const base = front(126);
  const shoulder: Point = [146, 66];
  const rear = load === "rear";
  // A rear-delt fly travels horizontally across the body. Project the arm
  // towards the viewer as the hand passes in front of the shoulder.
  const right = rear
    ? {
        joint: shift(shoulder, -15 + 48 * t, 18 - 20 * t),
        end: shift(shoulder, -44 + 107 * t, 25 - 22 * t),
      }
    : arm(shoulder, (load === "bell" ? 83 : 107) * (1 - t) - 4 * t, 81 - 77 * t);
  const hand = right.end;
  const farArm = arm([110, 66], 112, 48);
  const guide: Point = rear ? [53, 72] : [53, 202];
  return {
    ...base,
    arm: right,
    farArm,
    behind: load !== "bell" && <Cable x={32} pulley={guide} to={hand} lift={75 * t} />,
    foreground:
      load === "bell" ? (
        <Dumbbell at={hand} tilt={0} />
      ) : (
        <>
          <Rail points={[guide, hand]} color={steel} width={2.5} />
          <Rail points={[shift(hand, 0, -7), shift(hand, 0, 7)]} color={pad} width={6} />
        </>
      ),
  };
}

export const pulls = {
  "Тяга Т-грифа в наклоне": motion(
    "В наклоне атлет подтягивает свободный конец Т-грифа к животу. Другой конец грифа закреплён у пола.",
    tBarRow,
    0.27,
  ),
  "Тяга в наклоне одной рукой в нижнем блоке": motion(
    "Наклонив корпус и опираясь свободной рукой на бедро, атлет тянет рукоять нижнего блока к поясу и отпускает вперёд.",
    cableRow,
    0.33,
  ),
  "Пуловер с канатом в блоке": motion(
    "С небольшим наклоном корпуса атлет проводит канат от верхнего блока к бёдрам по дуге, почти не меняя сгиб локтей.",
    pullover,
    0.19,
  ),
  "Гиперэкстензия с отягощением за головой": motion(
    "Удерживая диск за головой, атлет наклоняется в тазобедренных суставах и поднимает корпус до линии ног.",
    (p) => backExtension(p, "plate"),
    0.22,
  ),
  "Гиперэкстензия со штангой в руках": motion(
    "Атлет опускает и поднимает корпус с опорой на бёдра. Штанга остаётся на вытянутых вниз руках.",
    (p) => backExtension(p, "bar"),
    0.16,
  ),
  "Подъём одной руки с гантелью в сторону": motion(
    "Атлет поднимает гантель в сторону до уровня плеча и опускает. Работает средняя дельта.",
    (p) => raise(p, "bell"),
    0.39,
  ),
  "Разведение одной рукой в нижнем блоке": motion(
    "Атлет тянет рукоять нижнего блока через сторону до высоты плеча и плавно опускает. Работает средняя дельта.",
    (p) => raise(p, "cable"),
    0.36,
  ),
  "Отведение руки в кроссовере": motion(
    "Атлет отводит руку с рукоятью поперёк корпуса и в сторону на уровне плеча, затем возвращает её перед собой. Работает задняя дельта.",
    (p) => raise(p, "rear"),
    0.48,
  ),
};
