import { Bench, Crossbar, Dumbbell, Guides, Rail, frame, pad, steel } from "./equipment";
import { front, motion, plant, reach, reflect, repeat, shift, type Point, type Pose } from "./pose";

// View from the foot of the incline bench. The elbows stay slightly bent
// as both arms sweep across the chest.
function inclineFly(phase: number): Pose {
  const t = repeat(phase);
  const hip: Point = [146, 158];
  const shoulder: Point = [104, 110];
  function sweep(start: Point, side: number) {
    function extend(origin: Point, degrees: number, radius: number) {
      const theta = (degrees * Math.PI) / 180;
      const across = side * radius * Math.sin(theta);
      const up = radius * Math.cos(theta);
      return shift(origin, -0.83 * across + 0.25 * up, 0.27 * across - 0.9 * up);
    }
    const spread = 85 - 75 * t;
    const joint = extend(start, spread, 33);
    return { joint, end: extend(joint, spread - 18, 32) };
  }
  const arm = sweep(shoulder, 1);
  const farArm = sweep(shift(shoulder, 22, -7), -1);
  return {
    hip,
    shoulder,
    arm,
    farArm,
    leg: plant(hip, [176, 218]),
    farLeg: plant([155, 155], [202, 209]),
    behind: (
      <>
        <Bench from={[128, 176]} to={[174, 176]} />
        <Rail
          points={[
            [71, 102],
            [134, 175],
          ]}
          width={15}
          color={pad}
        />
        <Dumbbell at={farArm.end} tilt={62} />
      </>
    ),
    foreground: <Dumbbell at={arm.end} tilt={62} />,
  };
}

function pecDeck(phase: number): Pose {
  const base = front(159, true);
  const t = repeat(phase);
  const joint: Point = [178 - 40 * t, 99 + 10 * t];
  const arm = { joint, end: shift(joint, 0, -31) };
  const farArm = reflect(arm);
  return {
    ...base,
    arm,
    farArm,
    behind: (
      <>
        <Bench from={[86, 178]} to={[170, 178]} />
        <rect x="101" y="71" width="54" height="99" rx="8" fill={steel} />
        <Rail
          points={[
            [128, 175],
            [128, 32],
            [85, 32],
            [171, 32],
          ]}
          color={frame}
        />
      </>
    ),
    foreground: [arm, farArm].map(({ joint, end }, i) => {
      const pivot: Point = [i ? 85 : 171, 32];
      return (
        <g key={i}>
          <Rail points={[pivot, shift(end, 0, -9), joint]} color={steel} width={6} />
          <circle cx={pivot[0]} cy={pivot[1]} r="7" fill={pad} />
          <Rail points={[shift(joint, 0, -16), joint]} width={14} color={pad} />
          <circle cx={end[0]} cy={end[1]} r="6" fill={i ? "#a95637" : "#db8656"} />
        </g>
      );
    }),
  };
}

// A three-quarter view separates the hands on the same vertical bar path.
// Only the grip changes between the two flat bench variations.
function smithBench(phase: number, style: "flat" | "incline" | "close"): Pose {
  const incline = style === "incline";
  const close = style === "close";
  const hip: Point = [148, 157];
  const shoulder: Point = incline ? [106, 117] : [93, 146];
  const t = repeat(phase);
  const center = shift(shoulder, 23, -57 + 33 * t);
  const grip = close ? 10 : 24;
  const hand = shift(center, -grip, grip / 8);
  const farHand = shift(center, grip, -grip / 8);
  const [x, y] = center;
  // At lockout the projected elbow lies between the shoulder and wrist.
  // Lowering the bar brings the elbows below the wrists, towards the hips.
  function pressingArm(start: Point, end: Point) {
    const dx = (start[0] - end[0]) / 2;
    const dy = (start[1] - end[1] + 33 * t) / 2;
    const joint = shift(end, dx * (1 - t) + (close ? 16 : 12) * t, dy + (31 - dy) * t);
    return { joint, end };
  }
  return {
    hip,
    shoulder,
    arm: pressingArm(shoulder, hand),
    farArm: pressingArm(shift(shoulder, 9, -3), farHand),
    leg: plant(hip, [188, 218]),
    farLeg: plant(shift(hip, 9, -3), [211, 207]),
    behind: (
      <>
        <Guides left={x - 65} right={x + 65} top={incline ? 14 : 35} />
        <Bench from={incline ? [126, 177] : [57, 159]} to={[172, 178]} />
        {incline && (
          <Rail
            points={[
              [76, 113],
              [132, 177],
            ]}
            width={14}
            color={pad}
          />
        )}
      </>
    ),
    foreground: (
      <>
        <g transform={`translate(${x} ${y}) skewY(-7.125)`}>
          <Rail
            points={[
              [-81, 0],
              [81, 0],
            ]}
            width={6}
          />
          {[-1, 1].map((side) => (
            <g key={side} transform={`translate(${side * 65} 0)`}>
              <rect x="-7" y="-10" width="14" height="20" rx="3" fill={steel} />
              <rect x={side * 10 - 6} y="-20" width="12" height="40" rx="5" fill={pad} />
              <path d={`M${side * 10} -14v28`} stroke={steel} strokeWidth="2" />
            </g>
          ))}
        </g>
        <circle cx={hand[0]} cy={hand[1]} r="5" fill="#db8656" />
        <circle cx={farHand[0]} cy={farHand[1]} r="5" fill="#a95637" />
      </>
    ),
    transform: incline ? undefined : "translate(0 -10)",
  };
}

function smithShoulders(phase: number): Pose {
  const base = front(159, true);
  const y = 38 + 57 * repeat(phase);
  const arm = reach([146, 99], [169, y]);
  return {
    ...base,
    arm,
    farArm: reflect(arm),
    behind: (
      <>
        <Guides left={61} right={195} top={14} />
        <Bench from={[88, 178]} to={[168, 178]} />
        <rect x="98" y="104" width="60" height="66" rx="8" fill={steel} />
        <Crossbar y={y} grip={41} />
      </>
    ),
  };
}

export const presses = {
  "Сведение рук с гантелями на наклонной скамье": motion(
    "На наклонной скамье атлет сводит гантели по дуге над грудью и разводит руки, сохраняя небольшой сгиб в локтях.",
    inclineFly,
    0.1,
  ),
  "Сведение согнутых рук в тренажёре": motion(
    "Атлет опирается предплечьями на подушки тренажёра, сводит локти перед грудью и разводит их в стороны.",
    pecDeck,
    0.21,
  ),
  "Жим лёжа на горизонтальной скамье в Смите": motion(
    "Лёжа на горизонтальной скамье, атлет опускает гриф по направляющим к груди и выжимает вверх.",
    (p) => smithBench(p, "flat"),
    0.25,
  ),
  "Жим лёжа на наклонной скамье в Смите": motion(
    "На наклонной скамье атлет опускает гриф по направляющим к верху груди и выжимает его вверх.",
    (p) => smithBench(p, "incline"),
    0.3,
  ),
  "Жим лёжа узким хватом в Смите": motion(
    "Лёжа на скамье, атлет берёт гриф узким хватом, сгибает локти вдоль корпуса и выжимает гриф вверх.",
    (p) => smithBench(p, "close"),
    0.34,
  ),
  "Жим из-за головы в тренажёре Смита": motion(
    "Сидя на скамье, атлет опускает гриф за голову по направляющим и выжимает вверх. Работает передняя дельта.",
    smithShoulders,
    0.27,
  ),
};
