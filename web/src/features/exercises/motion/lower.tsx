import { arm, leg, motion, plant, polar, repeat, shift, turn, type Point, type Pose } from "./pose";
import { Barbell, Bench, Dumbbell, Rail, frame, pad, steel } from "./equipment";

function squat(phase: number, load?: "bar" | "bells"): Pose {
  const t = repeat(phase);
  const end: Point = [121, 218];
  const joint = polar(end, -90 + 28 * t, 46);
  const hip = polar(joint, -90 - 94 * t, 48);
  const shoulder = polar(hip, -90 + 32 * t, 60);
  const bar = shift(shoulder, -5, -2);
  const hands =
    load === "bar"
      ? { joint: polar(shoulder, 110 + 32 * t, 32), end: bar }
      : load === "bells"
        ? arm(shoulder, 92, 82)
        : arm(shoulder, 75 - 71 * t, 64 - 71 * t);
  return {
    hip,
    shoulder,
    leg: { joint, end, shoe: 0 },
    arm: hands,
    headAngle: 10 * t,
    behind:
      load === "bar" ? (
        <Barbell at={bar} far />
      ) : (
        load === "bells" && <Dumbbell at={shift(hands.end, 12, -3)} />
      ),
    foreground:
      load === "bar" ? <Barbell at={bar} /> : load === "bells" && <Dumbbell at={hands.end} />,
  };
}

function frontSquat(phase: number): Pose {
  const t = repeat(phase);
  const ankle: Point = [121, 218];
  const hip = shift(ankle, -20 * t, -94 + 62 * t);
  const shoulder = polar(hip, -90 + 20 * t, 60);
  const bar = shift(shoulder, 10, -5);
  return {
    hip,
    shoulder,
    headAngle: 6 * t,
    leg: plant(hip, ankle),
    arm: { joint: polar(shoulder, 6, 33), end: bar },
    behind: <Barbell at={bar} far radius={17} />,
    foreground: <Barbell at={bar} radius={17} />,
  };
}

function goodMorning(phase: number): Pose {
  const t = repeat(phase);
  const lean = 65 * t;
  const ankle: Point = [118, 218];
  const knee = polar(ankle, -90 - 12 * t, 46);
  const hip = polar(knee, -90 - 41 * t, 48);
  const shoulder = polar(hip, -90 + lean, 60);
  const bar = polar(shoulder, -180 + lean, 8);
  return {
    hip,
    shoulder,
    headAngle: 55 * t,
    leg: { joint: knee, end: ankle, shoe: 0 },
    arm: { joint: polar(shoulder, 110 + 35 * t, 33), end: bar },
    behind: <Barbell at={shift(bar, -22, 3)} far radius={19} />,
    foreground: <Barbell at={bar} radius={19} />,
  };
}

// Pivot around the tip of the sole instead of sliding the supporting foot.
function ankleAtToe(toe: Point, shoe: number) {
  const theta = (shoe * turn) / 360;
  return shift(
    toe,
    -23 * Math.cos(theta) + 10 * Math.sin(theta),
    -23 * Math.sin(theta) - 10 * Math.cos(theta),
  );
}

function lunge(phase: number, kind: "forward" | "reverse" | "split"): Pose {
  const t = repeat(phase);
  const split = kind === "split";
  const step = Math.min(1, t * 1.35);
  const lift = 12 * Math.sin(step * Math.PI);
  const frontX = kind === "forward" ? 75 + 96 * step : 171;
  const rearX = kind === "reverse" ? 171 - 96 * step : 75;
  const hip: Point = [
    split ? 132 - 10 * t : kind === "forward" ? 75 + 47 * t : 171 - 49 * t,
    split ? 135 + 37 * t : 124 + 48 * t,
  ];
  const shoulder = polar(hip, -86 + 8 * t, 60);
  const rear: Point = split
    ? [61, 167]
    : ankleAtToe([rearX + 23, 228 - (kind === "reverse" ? lift : 0)], 67 * t);
  return {
    hip,
    shoulder,
    headAngle: 3,
    arm: arm(shoulder, 64, -50),
    leg: plant(hip, [frontX, 218 - (kind === "forward" ? lift : 0)]),
    farLeg: plant(shift(hip, split ? -4 : 0, 0), rear, split ? 105 : 67 * t),
    behind: split && <Bench from={[27, 195]} to={[76, 195]} />,
  };
}

function legPress(phase: number): Pose {
  const t = repeat(phase);
  const hip: Point = [76, 173];
  const shoulder = polar(hip, -118, 60);
  const foot = polar(hip, -31, 51 + 42 * t);
  const plate = shift(foot, 12, 4);
  return {
    hip,
    shoulder,
    headAngle: -12,
    leg: plant(hip, foot, -59),
    arm: arm(shoulder, 83, 56),
    behind: (
      <>
        <Rail
          points={[
            [27, 223],
            [222, 223],
            [222, 100],
          ]}
          color={frame}
        />
        <Rail
          points={[
            [76, 221],
            [76, 192],
            [112, 192],
            [222, 126],
          ]}
        />
        <Rail
          points={[
            [25, 126],
            [61, 191],
            [104, 191],
          ]}
          width={14}
          color={pad}
        />
        <Rail points={[plate, shift(plate, 16, 27)]} width={13} />
        <Rail points={[shift(plate, -8, 18), shift(plate, 19, -28)]} color={pad} width={12} />
      </>
    ),
    foreground: (
      <circle
        cx={plate[0] + 16}
        cy={plate[1] + 27}
        r="13"
        fill={steel}
        stroke={pad}
        strokeWidth="5"
      />
    ),
    transform: "translate(0 -14)",
  };
}

function roller(joint: Point, end: Point) {
  return (
    <>
      <Rail points={[joint, end]} width={7} color={frame} />
      <circle cx={joint[0]} cy={joint[1]} r="6" fill={steel} />
      <circle cx={end[0]} cy={end[1]} r="10" fill={pad} stroke={frame} strokeWidth="2" />
    </>
  );
}

function extension(phase: number): Pose {
  const hip: Point = [80, 152];
  const shoulder = polar(hip, -100, 60);
  const legs = leg(hip, 3, 95 - 91 * repeat(phase), -80 * repeat(phase));
  return {
    hip,
    shoulder,
    leg: legs,
    arm: arm(shoulder, 101, 49),
    behind: (
      <>
        <Bench from={[53, 172]} to={[119, 172]} />
        <Rail
          points={[
            [40, 89],
            [55, 170],
          ]}
          color={pad}
          width={14}
        />
      </>
    ),
    foreground: roller(legs.joint, polar(legs.joint, 80 - 91 * repeat(phase), 37)),
    transform: "translate(0 -10)",
  };
}

function curl(phase: number): Pose {
  const hip: Point = [116, 151];
  const shoulder: Point = [176, 151];
  const t = repeat(phase);
  const legs = leg(hip, 180, 180 + 106 * t, 90 + 106 * t);
  return {
    hip,
    shoulder,
    headAngle: 70,
    arm: arm(shoulder, 131, 43),
    leg: legs,
    behind: <Bench from={[67, 171]} to={[186, 171]} />,
    foreground: roller(legs.joint, polar(legs.joint, 195 + 106 * t, 37)),
    transform: "translate(0 -30)",
  };
}

function mat(phase: number, crunch: boolean): Pose {
  const t = repeat(phase);
  const shoulder: Point = crunch ? polar([134, 190], -180 + 32 * t, 60) : [74, 190];
  const hip: Point = crunch ? [134, 190] : polar(shoulder, -34 * t, 60);
  return {
    hip,
    shoulder,
    headAngle: crunch ? -90 + 47 * t : -90,
    leg: plant(hip, [181, 196]),
    arm: crunch ? arm(shoulder, -53, 187) : arm(shoulder, 15, 2),
    behind: (
      <Rail
        points={[
          [21, 209],
          [222, 209],
        ]}
        width={6}
      />
    ),
    floor: 212,
    transform: "translate(0 -46)",
  };
}

function calf(phase: number): Pose {
  const t = repeat(phase);
  const ankle = ankleAtToe([145, 228], 36 * t);
  const hip = shift(ankle, 0, -94);
  const shoulder = shift(hip, 0, -60);
  return { hip, shoulder, leg: plant(hip, ankle, 36 * t), arm: arm(shoulder, 116, 7) };
}

function deadlift(phase: number, romanian: boolean): Pose {
  const t = repeat(phase);
  const hip: Point = [118 - (romanian ? 32 : 28) * t, 124 + (romanian ? 8 : 51) * t];
  const shoulder = polar(hip, -90 + (romanian ? 69 : 49) * t, 60);
  const hands = arm(shoulder, 78 + 20 * t, 78 + 20 * t);
  return {
    hip,
    shoulder,
    arm: hands,
    leg: plant(hip, [118, 218]),
    behind: <Barbell at={hands.end} far />,
    foreground: <Barbell at={hands.end} />,
  };
}

export const lower = {
  Приседания: motion(
    "Атлет отводит таз назад, сгибает колени и вытягивает руки вперёд, затем встаёт.",
    (p) => squat(p),
  ),
  "Приседания с гантелями": motion(
    "Атлет приседает и встаёт, удерживая гантели по бокам на вытянутых руках.",
    (p) => squat(p, "bells"),
    0.34,
  ),
  "Приседания со штангой на плечах": motion(
    "Штанга лежит на плечах. Атлет приседает, сохраняя опору на всю стопу, и встаёт.",
    (p) => squat(p, "bar"),
  ),
  "Фронтальные приседания со штангой": motion(
    "Штанга лежит на плечах спереди. Атлет держит локти высоко, приседает и встаёт.",
    frontSquat,
  ),
  "Доброе утро со штангой": motion(
    "Штанга лежит на верхней части спины. Атлет слегка сгибает колени, отводит таз назад, наклоняет корпус и выпрямляется.",
    goodMorning,
  ),
  "Выпады вперёд": motion(
    "Атлет шагает вперёд, сгибает обе ноги и отталкивается передней стопой, возвращаясь на место.",
    (p) => lunge(p, "forward"),
  ),
  "Выпады назад": motion(
    "Атлет делает шаг назад, опускает заднее колено к полу и возвращается в стойку.",
    (p) => lunge(p, "reverse"),
    0.26,
  ),
  "Болгарские выпады": motion(
    "Задняя стопа на скамье. Атлет опускается и поднимается на передней ноге.",
    (p) => lunge(p, "split"),
  ),
  "Жим ногами": motion(
    "Сидя в тренажёре, атлет выжимает платформу обеими ногами и плавно сгибает колени.",
    legPress,
    0.27,
  ),
  "Разгибание ног в тренажёре": motion(
    "Сидя на скамье, атлет выпрямляет ноги, поднимая валик голенями, и опускает его.",
    extension,
    0.36,
  ),
  "Сгибание ног в тренажёре": motion(
    "Лёжа на животе, атлет сгибает колени, приближая пятки к ягодицам, и распрямляет ноги.",
    curl,
    0.33,
  ),
  "Ягодичный мост": motion(
    "Лёжа на спине с согнутыми коленями, атлет поднимает и опускает таз с опорой на плечи и стопы.",
    (p) => mat(p, false),
  ),
  "Классическая становая тяга со штангой": motion(
    "Атлет поднимает штангу с пола, разгибая ноги и выпрямляя корпус, затем опускает её вдоль ног.",
    (p) => deadlift(p + 0.5, false),
    0,
  ),
  "Румынская тяга": motion(
    "Атлет отводит таз назад, опускает штангу вдоль ног, слегка согнув колени, и выпрямляется.",
    (p) => deadlift(p, true),
  ),
  Скручивания: motion(
    "Лёжа на спине с согнутыми ногами, атлет приподнимает плечи и лопатки и опускает их на коврик.",
    (p) => mat(p, true),
  ),
  "Подъёмы на носки стоя": motion(
    "Атлет поднимает пятки, сохраняя опору на переднюю часть стоп, затем опускает их.",
    calf,
  ),
};
