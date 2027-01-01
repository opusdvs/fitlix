import { Bench, Cable, Rail, frame, pad, steel, stack } from "./equipment";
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

function declineCrunch(phase: number): Pose {
  const t = repeat(phase);
  const hip: Point = [131, 155];
  const shoulder = polar(hip, -201 + 40 * t, 60);
  return {
    hip,
    shoulder,
    headAngle: -111 + 54 * t,
    arm: arm(shoulder, -80 + 40 * t, 158 + 40 * t),
    leg: plant(hip, [197, 151], -18),
    behind: (
      <>
        <Bench from={[38, 213]} to={[187, 154]} />
        <Rail
          points={[
            [179, 156],
            [166, 107],
          ]}
          color={frame}
        />
      </>
    ),
    foreground: (
      <>
        <circle cx="165" cy="127" r="11" fill={steel} />
        <circle cx="189" cy="144" r="10" fill={pad} />
      </>
    ),
    transform: "translate(0 -35)",
  };
}

function reverseCrunch(phase: number): Pose {
  const t = repeat(phase);
  const shoulder: Point = [79, 188];
  const hip = polar(shoulder, -19 * t, 60);
  return {
    hip,
    shoulder,
    headAngle: -90,
    arm: arm(shoulder, 15, 0),
    leg: leg(hip, -58 - 59 * t, 13 - 45 * t, -78 - 45 * t),
    behind: (
      <Rail
        points={[
          [19, 205],
          [227, 205],
        ]}
        width={6}
      />
    ),
    floor: 209,
    transform: "translate(0 -30)",
  };
}

function sideBend(phase: number): Pose {
  const base = front(126);
  const t = repeat(phase);
  const tilt = 18 - 40 * t;
  const shoulder = polar(base.hip, -90 + tilt, 60);
  const hands = arm(polar(shoulder, tilt, 18), 75 + tilt, 75 + tilt);
  const farArm = arm(polar(shoulder, 180 + tilt, 18), 196 + tilt, 309 + tilt);
  return {
    ...base,
    shoulder,
    arm: hands,
    farArm,
    behind: <Cable x={230} pulley={[214, 205]} to={hands.end} lift={50 * t} />,
    foreground: (
      <Rail points={[shift(hands.end, -7, 4), shift(hands.end, 7, -4)]} color={pad} width={6} />
    ),
  };
}

function machineCrunch(phase: number): Pose {
  const t = repeat(phase);
  const hip: Point = [101, 159];
  const shoulder = polar(hip, -94 + 48 * t, 60);
  const handle = polar(shoulder, 2 + 48 * t, 28);
  const pivot: Point = [79, 132];
  return {
    hip,
    shoulder,
    headAngle: 12 + 51 * t,
    arm: reach(shoulder, handle),
    leg: plant(hip, [167, 218]),
    behind: (
      <>
        {stack(35, 52 * t)}
        <Bench from={[74, 178]} to={[137, 178]} />
        <Rail
          points={[
            [35, 51],
            [70, 51],
            [70, 211],
          ]}
          color={frame}
        />
        <Rail points={[[35, 152 - 52 * t], [35, 47], [70, 47], pivot]} color={pad} width={3} />
        <Rail points={[pivot, shift(shoulder, -14, -13), handle]} width={8} />
        <circle cx={pivot[0]} cy={pivot[1]} r="12" fill={steel} />
      </>
    ),
    foreground: <Rail points={[handle, polar(handle, 92 + 48 * t, 16)]} width={13} color={pad} />,
  };
}

function plank(phase: number): Pose {
  // Subtle breathing while both forearms and the toes stay planted.
  const ankle: Point = [29, 169];
  const hip = polar(ankle, -5, 94);
  const shoulder = polar(hip, -5 - 2 * repeat(phase), 60);
  const hands = { joint: [181, 188] as Point, end: [213, 188] as Point };
  return {
    hip,
    shoulder,
    arm: hands,
    leg: plant(hip, ankle, 76),
    behind: (
      <Rail
        points={[
          [15, 197],
          [238, 197],
        ]}
        width={6}
      />
    ),
    floor: 201,
    transform: "translate(0 -40)",
  };
}

export const core = {
  "Скручивания на скамье с обратным наклоном": motion(
    "Атлет лежит головой вниз на наклонной скамье, фиксирует ноги под валиками и приподнимает плечи, скручивая корпус.",
    declineCrunch,
    0.36,
  ),
  "Наклоны в стороны в нижнем блоке": motion(
    "Удерживая рукоять нижнего блока, атлет наклоняет корпус в противоположную сторону и возвращается, сохраняя таз неподвижным.",
    sideBend,
    0.45,
  ),
  "Скручивания в тренажёре": motion(
    "Сидя в тренажёре, атлет удерживает рукояти, приближает рёбра к тазу и плавно выпрямляется.",
    machineCrunch,
    0.36,
  ),
  "Обратные скручивания": motion(
    "Лёжа на спине, атлет подтягивает согнутые колени к груди, отрывая таз от коврика, затем опускает его.",
    reverseCrunch,
    0.41,
  ),
  Планка: motion(
    "С опорой на предплечья и носки атлет удерживает тело на одной линии и ровно дышит.",
    plank,
    0,
    4200,
  ),
};
