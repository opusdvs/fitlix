import { Barbell, Bench, Dumbbell, Rail, pad, frame, steel } from "./equipment";
import {
  arm,
  leg,
  motion,
  plant,
  polar,
  reach,
  repeat,
  shift,
  type Limb,
  type Point,
  type Pose,
} from "./pose";

function press(phase: number, load: "bar" | "bells" | "incline"): Pose {
  const t = repeat(phase);
  const hip: Point = [133, 154];
  const shoulder = polar(hip, load === "incline" ? -146 : -180, 60);
  const hand = shift(shoulder, 19 * t, -65 + 45 * t);
  const bar = load === "bar";
  return {
    hip,
    shoulder,
    headAngle: -90 + (load === "incline" ? 34 : 0),
    transform: load === "incline" ? "translate(0 -10)" : "translate(0 -24)",
    leg: plant(hip, [189, 218]),
    arm: reach(shoulder, hand),
    behind: (
      <>
        {load === "incline" ? (
          <Rail points={[shift(shoulder, -28, 3), [130, 174]]} color={pad} width={14} />
        ) : null}
        <Bench from={[load === "incline" ? 112 : 44, 174]} to={[159, 174]} />
        {bar ? <Barbell at={hand} far /> : <Dumbbell at={shift(hand, 12, -3)} />}
      </>
    ),
    foreground: bar ? <Barbell at={hand} radius={19} /> : <Dumbbell at={hand} />,
  };
}

// The front view projects the thighs toward the viewer when seated.
function front(hipY: number, seated = false) {
  const hip: Point = [128, hipY];
  const shoulder = shift(hip, 0, -60);
  const legs = (side: number) => {
    const end = shift(hip, side * 27, seated ? 59 : 92);
    return { joint: shift(hip, side * 25, seated ? 13.1 : 47), end, shoe: 0 };
  };
  return { hip, shoulder, frontView: true, leg: legs(1), farLeg: legs(-1) };
}

function reflect({ joint, end }: Limb): Limb {
  return { joint: [256 - joint[0], joint[1]], end: [256 - end[0], end[1]] };
}

function bells(right: Limb) {
  const left = reflect(right);
  return {
    arm: right,
    farArm: left,
    foreground: (
      <>
        <Dumbbell at={right.end} tilt={0} />
        <Dumbbell at={left.end} tilt={0} />
      </>
    ),
  };
}

function fly(phase: number): Pose {
  // Three-quarter view from the foot of the bench. Project the arm arcs
  // onto the transverse and vertical axes instead of flattening the fly.
  const spread = 90 - 89 * repeat(phase);
  function open(start: Point, side: number) {
    function extend(origin: Point, degrees: number, radius: number) {
      const theta = (degrees * Math.PI) / 180;
      const across = side * radius * Math.sin(theta);
      return shift(origin, -0.75 * across, 0.44 * across - 0.88 * radius * Math.cos(theta));
    }
    const joint = extend(start, spread, 33);
    return { joint, end: extend(joint, spread - 16, 32) };
  }
  const hip: Point = [143, 148];
  const shoulder: Point = [100, 120];
  const hands = open(shoulder, 1);
  const farArm = open(shift(shoulder, 10, -7), -1);
  return {
    hip,
    shoulder,
    arm: hands,
    farArm,
    leg: plant(hip, [162, 220]),
    farLeg: plant([153, 145], [201, 202]),
    behind: (
      <>
        <Bench from={[66, 121]} to={[167, 182]} floor={215} />
        <Dumbbell at={farArm.end} tilt={38} />
      </>
    ),
    foreground: <Dumbbell at={hands.end} tilt={38} />,
    floor: 225,
    transform: "translate(6 -7)",
  };
}

function overhead(phase: number, seated: boolean): Pose {
  const t = repeat(phase);
  const base = front(seated ? 159 : 145, seated);
  const hands = reach(
    shift(base.shoulder, 18, 0),
    shift(base.shoulder, seated ? 44 - 17 * t : 34, -3 - 60 * t),
  );
  const transform = "translate(13 8) scale(.9)";
  if (seated)
    return {
      ...base,
      ...bells(hands),
      transform,
      behind: (
        <>
          <Bench from={[88, 178]} to={[168, 178]} />
          <rect x="98" y="78" width="60" height="96" rx="8" fill={steel} />
        </>
      ),
    };
  const y = hands.end[1];
  return {
    ...base,
    arm: hands,
    farArm: reflect(hands),
    floor: 247,
    transform,
    foreground: (
      <g transform={`translate(0 ${y})`}>
        <Rail
          points={[
            [33, 0],
            [223, 0],
          ]}
          width={6}
        />
        <path d="M53 -22V22M203 -22V22" stroke={pad} strokeWidth="14" />
        <path d="M41 -15V15M215 -15V15" stroke={steel} strokeWidth="7" />
        <circle cx={hands.end[0]} r="5" fill="#db8656" />
        <circle cx={256 - hands.end[0]} r="5" fill="#a95637" />
      </g>
    ),
  };
}

function lateral(phase: number): Pose {
  const base = front(126);
  const t = repeat(phase);
  return { ...base, ...bells(arm([146, 66], 85 - 90 * t, 79 - 75 * t)) };
}

function biceps(phase: number): Pose {
  const hip: Point = [116, 124];
  const shoulder: Point = [116, 64];
  const hands = arm(shoulder, 85, 78 - 139 * repeat(phase));
  const farArm = arm(shift(shoulder, 9, -3), 65, 66 - 117 * repeat(phase));
  return {
    hip,
    shoulder,
    arm: hands,
    farArm,
    leg: leg(hip, 90, 90),
    behind: <Dumbbell at={farArm.end} />,
    foreground: <Dumbbell at={hands.end} />,
  };
}

function stack(x: number, lift: number) {
  return (
    <g transform={`translate(${x} 0)`}>
      <Rail
        points={[
          [0, 31],
          [0, 223],
        ]}
        color={frame}
      />
      <Rail
        points={[
          [-15, 222],
          [15, 222],
        ]}
        color={steel}
      />
      <rect x="-14" y="165" width="28" height="52" rx="4" fill={pad} />
      <path d="M-14 176H14M-14 187H14M-14 198H14M-14 209H14" stroke={frame} strokeWidth="2" />
      <rect x="-14" y={152 - lift} width="28" height="12" rx="3" fill={steel} />
    </g>
  );
}

function triceps(phase: number): Pose {
  const t = repeat(phase);
  const hip: Point = [81, 124];
  const shoulder = polar(hip, -79, 60);
  const hands = arm(shoulder, 90, -18 + 105 * t);
  return {
    hip,
    shoulder,
    leg: plant(hip, [81, 218]),
    arm: hands,
    behind: (
      <>
        {stack(205, 55 * t)}
        <Rail
          points={[
            [205, 42],
            [159, 42],
          ]}
        />
        <Rail
          points={[hands.end, [156, 32], [205, 32], [205, 157 - 55 * t]]}
          color={pad}
          width={3}
        />
        <circle cx="158" cy="40" r="10" fill={steel} />
      </>
    ),
    foreground: (
      <Rail points={[shift(hands.end, -8, 3), shift(hands.end, 8, -3)]} color={pad} width={6} />
    ),
  };
}

function verticalPull(phase: number, seated: boolean): Pose {
  const t = repeat(phase);
  const base = front(seated ? 159 : 148 - 46 * t, seated);
  const y = seated ? 42 + 68 * t : 31;
  const hands = reach(shift(base.shoulder, 18, 0), [176, y]);
  const bar = (
    <Rail
      points={[
        [60, y + 7],
        [80, y],
        [176, y],
        [196, y + 7],
      ]}
      color={pad}
      width={7}
    />
  );
  return {
    ...base,
    arm: hands,
    farArm: reflect(hands),
    transform: "translate(16 15) scale(.875)",
    floor: seated ? 228 : null,
    behind: seated ? (
      <>
        {stack(222, 68 * t)}
        <Rail
          points={[
            [128, 30],
            [128, 13],
            [222, 13],
            [222, 34],
          ]}
          color={frame}
        />
        <Rail
          points={[
            [128, y],
            [128, 12],
            [222, 12],
            [222, 153 - 68 * t],
          ]}
          width={3}
          color={pad}
        />
        <Bench from={[84, 177]} to={[172, 177]} />
      </>
    ) : (
      bar
    ),
    foreground: seated && (
      <>
        {bar}
        <Rail
          points={[
            [85, 155],
            [171, 155],
          ]}
          color={steel}
          width={12}
        />
      </>
    ),
  };
}

function hangingRaise(phase: number): Pose {
  const hip: Point = [119, 153];
  const shoulder: Point = [119, 93];
  const t = repeat(phase);
  return {
    hip,
    shoulder,
    arm: arm(shoulder, -104, -104),
    farArm: arm(shift(shoulder, 9, -3), -78, -78),
    leg: leg(hip, 90 - 99 * t, 90 - 92 * t, -80 * t),
    floor: null,
    transform: "translate(16 4) scale(.875)",
    behind: (
      <Rail
        points={[
          [71, 35],
          [176, 21],
        ]}
        color={pad}
        width={8}
      />
    ),
  };
}

function seatedRow(phase: number): Pose {
  const t = repeat(phase);
  const hip: Point = [75, 167];
  const shoulder = polar(hip, -84 - 12 * t, 60);
  const hands = reach(shoulder, shift(shoulder, 61 - 42 * t, 21 + 6 * t));
  return {
    hip,
    shoulder,
    leg: plant(hip, [158, 197], -60),
    arm: hands,
    behind: (
      <>
        {stack(222, 56 * t)}
        <Bench from={[47, 186]} to={[99, 186]} />
        <Rail
          points={[
            [170, 206],
            [186, 167],
          ]}
          color={pad}
          width={10}
        />
        <Rail
          points={[hands.end, [205, 135], [205, 30], [222, 30], [222, 154 - 56 * t]]}
          width={3}
          color={pad}
        />
        <circle cx="205" cy="135" r="9" fill={steel} />
      </>
    ),
    foreground: (
      <Rail points={[shift(hands.end, 0, -8), shift(hands.end, 0, 8)]} color={pad} width={5} />
    ),
  };
}

function bentRow(phase: number, dumbbell: boolean): Pose {
  const t = repeat(phase);
  const hip: Point = dumbbell ? [94, 119] : [90, 139];
  const shoulder = polar(hip, dumbbell ? -7 : -29, 60);
  const hands = reach(
    shoulder,
    shift(shoulder, (dumbbell ? -35 : -22) * t, 65 - (dumbbell ? 48 : 36) * t),
  );
  return {
    hip,
    shoulder,
    arm: hands,
    leg: plant(hip, [75, dumbbell ? 211 : 218]),
    farLeg: dumbbell ? leg(shift(hip, 9, -3), 88, 180, 90) : undefined,
    farArm: dumbbell ? reach(shift(shoulder, 9, -3), [187, 167], -1) : undefined,
    behind: dumbbell ? (
      <Bench from={[75, 178]} to={[201, 178]} floor={221} />
    ) : (
      <Barbell at={hands.end} far />
    ),
    foreground: dumbbell ? <Dumbbell at={hands.end} /> : <Barbell at={hands.end} />,
    floor: dumbbell ? 221 : 228,
    transform: "translate(0 -15)",
  };
}

function pushUp(phase: number): Pose {
  const t = repeat(phase);
  const ankle: Point = [28, 166];
  const tilt = -17 + 15 * t;
  const hip = polar(ankle, tilt, 94);
  const shoulder = polar(hip, tilt, 60);
  return {
    hip,
    shoulder,
    leg: plant(hip, ankle, 76),
    arm: reach(shoulder, [177, 184]),
    floor: 190,
    transform: "translate(0 -30)",
  };
}

function dip(phase: number): Pose {
  const t = repeat(phase);
  const shoulder: Point = [125 + 14 * t, 74 + 40 * t];
  const hip = polar(shoulder, 101 + 9 * t, 60);
  const hands = reach(shoulder, [120, 138]);
  return {
    shoulder,
    hip,
    arm: hands,
    leg: leg(hip, 69, 166 + 30 * t, 68 + 30 * t),
    behind: (
      <>
        <Rail
          points={[
            [99, 223],
            [99, 135],
            [165, 135],
          ]}
          color={frame}
        />
        <Rail
          points={[
            [60, 223],
            [60, 139],
          ]}
          color={steel}
        />
      </>
    ),
    foreground: (
      <Rail
        points={[
          [60, 141],
          [140, 141],
        ]}
        color={pad}
        width={9}
      />
    ),
  };
}

function backExtension(phase: number): Pose {
  const hip: Point = [118, 138];
  const shoulder = polar(hip, -40 + 76 * repeat(phase), 60);
  return {
    hip,
    shoulder,
    leg: leg(hip, 140, 140, 47),
    arm: arm(shoulder, 145 + 76 * repeat(phase), -24 + 76 * repeat(phase)),
    behind: (
      <>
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
    foreground: <circle cx="57" cy="182" r="11" fill={steel} />,
    transform: "translate(0 -19)",
  };
}

export const upper = {
  Подтягивания: motion(
    "Из виса на перекладине атлет подтягивается, поднимая подбородок над ней, затем опускается.",
    (p) => verticalPull(p, false),
    0.36,
  ),
  "Тяга верхнего блока": motion(
    "Сидя в тренажёре, атлет тянет рукоять сверху к груди, опуская локти, затем выпрямляет руки.",
    (p) => verticalPull(p, true),
    0.33,
  ),
  "Тяга горизонтального блока": motion(
    "Сидя с опорой стопами, атлет тянет рукоять к животу, отводя локти назад, и выпрямляет руки.",
    seatedRow,
    0.31,
  ),
  "Тяга гантели": motion(
    "С опорой ладонью и коленом на скамью атлет подтягивает гантель к поясу и опускает её.",
    (p) => bentRow(p, true),
    0.32,
  ),
  "Тяга штанги в наклоне": motion(
    "Удерживая наклон корпуса, атлет тянет штангу к животу и опускает её на вытянутых руках.",
    (p) => bentRow(p, false),
    0.27,
  ),
  "Жим штанги лёжа": motion(
    "Лёжа на скамье с опорой стопами на пол, атлет опускает штангу к груди и выжимает её вверх.",
    (p) => press(p, "bar"),
    0.27,
  ),
  "Жим гантелей лёжа": motion(
    "Лёжа на скамье, атлет опускает гантели по бокам от груди и выжимает их вверх.",
    (p) => press(p, "bells"),
    0.27,
  ),
  "Жим гантелей на наклонной скамье": motion(
    "Опираясь спиной на наклонную скамью, атлет опускает гантели к верхней части груди и выжимает вверх.",
    (p) => press(p, "incline"),
    0.27,
  ),
  "Разведение гантелей лёжа": motion(
    "Лёжа на скамье, атлет сводит слегка согнутые руки с гантелями над грудью и разводит их по дуге.",
    fly,
    0.08,
  ),
  "Отжимания от пола": motion(
    "С опорой на ладони и носки атлет опускает грудь к полу и выпрямляет руки, удерживая корпус прямо.",
    pushUp,
    0.21,
  ),
  "Отжимания на брусьях": motion(
    "В упоре на брусьях атлет сгибает локти, слегка наклоняясь вперёд, и поднимается на прямые руки.",
    dip,
    0.32,
  ),
  "Жим штанги стоя": motion(
    "Стоя, атлет выжимает штангу от плеч над головой и опускает её обратно.",
    (p) => overhead(p, false),
    0.36,
  ),
  "Жим гантелей сидя": motion(
    "Сидя на скамье, атлет поднимает гантели от плеч над головой и возвращает их к плечам.",
    (p) => overhead(p, true),
    0.32,
  ),
  "Махи гантелями в стороны": motion(
    "Атлет поднимает слегка согнутые руки с гантелями через стороны до уровня плеч и опускает их.",
    lateral,
  ),
  "Сгибание рук с гантелями": motion(
    "Атлет сгибает локти, поднимая гантели к плечам, затем опускает их вдоль корпуса.",
    biceps,
    0.34,
  ),
  "Разгибание рук на блоке": motion(
    "Прижав локти к бокам, атлет разгибает руки с рукоятью блока вниз и плавно сгибает их.",
    triceps,
    0.25,
  ),
  "Подъём ног в висе": motion(
    "В висе на перекладине атлет поднимает прямые ноги перед собой и опускает их.",
    hangingRaise,
  ),
  Гиперэкстензия: motion(
    "С опорой бёдрами на тренажёр атлет наклоняется вперёд и поднимает корпус до одной линии с ногами.",
    backExtension,
    0.16,
  ),
};
