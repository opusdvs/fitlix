import {
  round,
  arm,
  leg,
  motion,
  plant,
  polar,
  reach,
  repeat,
  shift,
  turn,
  type Point,
  type Pose,
} from "./pose";
import { Rail, frame, pad, steel } from "./equipment";

function row(phase: number): Pose {
  // Legs, trunk, then arms on the drive. Reverse that sequence on the recovery.
  const drive = phase < 0.4 ? phase / 0.4 : (1 - phase) / 0.6;
  function stage(start: number, end: number) {
    return repeat(Math.max(0, Math.min(1, (drive - start) / (end - start))) / 2);
  }
  const hip: Point = [116 - 57 * stage(0, 0.65), 166];
  const shoulder = polar(hip, -66 - 43 * stage(0.39, 0.83), 60);
  const pull = stage(0.63, 1);
  const hands = reach(shoulder, shift(shoulder, 63 - 39 * pull, 15 + 11 * pull));
  return {
    hip,
    shoulder,
    arm: hands,
    leg: plant(hip, [150, 186], -63),
    behind: (
      <>
        <Rail
          points={[
            [32, 222],
            [32, 198],
            [222, 198],
            [222, 222],
          ]}
          color={frame}
        />
        <Rail
          points={[
            [20, 198],
            [231, 198],
          ]}
          color={steel}
        />
        <circle cx="221" cy="168" r="26" fill={pad} />
        <circle cx="221" cy="168" r="17" fill={steel} />
        <circle cx="221" cy="168" r="8" fill={frame} />
        <Rail
          points={[
            [159, 194],
            [176, 154],
          ]}
          color={pad}
        />
        <Rail
          points={[
            [hip[0], 185],
            [hip[0], 193],
          ]}
          width={20}
        />
        <Rail
          points={[
            [hip[0] - 15, 183],
            [hip[0] + 15, 183],
          ]}
          color={pad}
          width={10}
        />
        <Rail points={[hands.end, [222, 156]]} width={3} />
      </>
    ),
    foreground: (
      <Rail points={[shift(hands.end, -7, 4), shift(hands.end, 7, -4)]} color={pad} width={6} />
    ),
    transform: "translate(0 -20)",
  };
}

// Interpolate a closed sequence of angles with matching tangents at each keyframe.
function cycle(phase: number, values: number[]) {
  const position = phase * values.length;
  const i = Math.floor(position);
  const t = position - i;
  const sample = (n: number) => values[(i + n + values.length) % values.length];
  const a = sample(0),
    b = sample(1);
  const start = (b - sample(-1)) / 2,
    end = (sample(2) - a) / 2;
  return a + (b - a) * t * t * (3 - 2 * t) + t * (1 - t) * ((1 - t) * start - t * end);
}

function gait(phase: number, run: boolean): Pose {
  const swing = Math.cos(phase * turn);
  const hip: Point = [run ? 117 : 121, 0];
  function stride(side: number) {
    const p = phase + (side === 1 ? 0 : 0.5);
    const start = side === 1 ? hip : shift(hip, 8, -2);
    return run
      ? leg(
          start,
          cycle(p, [27, 43, 66, 100, 117, 108, 76, 41]),
          cycle(p, [72, 73, 102, 121, 153, 190, 172, 111]),
          cycle(p, [-20, -9, 0, 35, 67, 80, 61, 13]),
        )
      : leg(
          start,
          cycle(p, [64, 68, 85, 101, 111, 102, 76, 61]),
          cycle(p, [69, 83, 91, 104, 121, 140, 126, 96]),
          cycle(p, [-12, 0, 0, 0, 27, 48, 22, -3]),
        );
  }
  const near = stride(1);
  const far = stride(-1);
  function sole(foot: typeof near) {
    const theta = (foot.shoe * turn) / 360;
    return foot.end[1] + 10 * Math.cos(theta) + (theta < 0 ? -8 : 23) * Math.sin(theta);
  }
  // Walking always has a support foot. Running includes a short flight phase.
  const contact = 228 - Math.max(sole(near), sole(far));
  hip[1] = round(run ? Math.min(contact, 122 - 8 * Math.cos(2 * phase * turn)) : contact);
  const shoulder = polar(hip, run ? -78 : -87, 60);
  function pump(side: number) {
    const upper = (run ? 96 : 99) + (run ? 48 : 26) * swing * side;
    return arm(side === 1 ? shoulder : shift(shoulder, 9, -3), upper, upper - (run ? 98 : 27));
  }
  return {
    hip,
    shoulder,
    headAngle: 4,
    arm: pump(1),
    farArm: pump(-1),
    leg: stride(1),
    farLeg: stride(-1),
  };
}

function wheel(x: number, phase: number) {
  return (
    <g transform={`translate(${x} 187) rotate(${phase * 720})`}>
      <circle r="38" stroke={pad} strokeWidth="6" fill="none" />
      <path d="M0 -34V34M-34 0H34M-24 -24L24 24M24 -24L-24 24" stroke={frame} strokeWidth="2" />
      <circle r="6" fill={steel} />
    </g>
  );
}

function bike(phase: number, stationary: boolean): Pose {
  const hip: Point = [93, 106];
  const shoulder = polar(hip, stationary ? -63 : -45, 60);
  const handle: Point = stationary ? [170, 86] : [179, 105];
  const crank: Point = [118, 178];
  const near = polar(crank, phase * 360, 20);
  const far = polar(crank, phase * 360 + 180, 20);
  return {
    hip,
    shoulder,
    headAngle: 14,
    arm: reach(shoulder, handle),
    leg: plant(hip, shift(near, -9, -10)),
    farLeg: plant(shift(hip, 9, -3), shift(far, -9, -10)),
    behind: (
      <>
        {stationary ? (
          <>
            <Rail
              points={[
                [55, 222],
                [92, 122],
                [118, 178],
                [176, 222],
              ]}
              color={frame}
            />
            <Rail
              points={[
                [40, 224],
                [80, 224],
              ]}
            />
            <Rail
              points={[
                [147, 224],
                [195, 224],
              ]}
            />
            <circle cx="158" cy="177" r="32" fill={steel} />
            <circle cx="158" cy="177" r="20" fill={pad} />
            <Rail
              points={[
                [158, 171],
                [185, 77],
                [164, 77],
              ]}
            />
            <Rail
              points={[
                [165, 86],
                [189, 86],
              ]}
              color={pad}
            />
          </>
        ) : (
          <>
            {wheel(48, phase)}
            {wheel(208, phase)}
            <Rail points={[[48, 187], [98, 138], [178, 138], crank, [48, 187]]} width={6} />
            <Rail points={[[208, 187], [174, 109], handle, [191, 105]]} width={6} />
          </>
        )}
        <Rail points={[crank, [92, 122]]} />
        <Rail
          points={[
            [78, 123],
            [108, 123],
          ]}
          width={10}
          color={pad}
        />
        <circle cx={crank[0]} cy={crank[1]} r="14" fill={pad} />
        <Rail points={[far, crank, near]} width={5} color={frame} />
        <Rail points={[shift(near, -9, 2), shift(near, 9, 2)]} color={pad} width={4} />
      </>
    ),
    transform: stationary ? undefined : "translate(0 -14)",
  };
}

function elliptical(phase: number): Pose {
  const hip: Point = [107, round(116 + 4 * Math.sin(turn * phase * 2))];
  const shoulder = polar(hip, -83, 60);
  function side(s: number) {
    const step = s * Math.cos(phase * turn);
    const pedal: Point = [110 + 35 * step, 198 + 9 * s * Math.sin(phase * turn)];
    const pivot: Point = [158, 114];
    const handle: Point = [round(158 - 20 * step), 61];
    return {
      pedal,
      handle,
      rig: (
        <>
          <Rail
            points={[shift(pedal, -24, 0), shift(pedal, 62, 0), pivot, handle]}
            width={6}
            color={s === 1 ? steel : frame}
          />
          <Rail points={[shift(pedal, -12, 0), shift(pedal, 24, 0)]} color={pad} />
          <Rail points={[handle, shift(handle, 0, -12)]} color={pad} />
        </>
      ),
    };
  }
  const near = side(1),
    far = side(-1);
  return {
    hip,
    shoulder,
    leg: plant(hip, shift(near.pedal, 0, -11)),
    farLeg: plant(shift(hip, 9, -3), shift(far.pedal, 0, -11)),
    arm: reach(shoulder, near.handle),
    farArm: reach(shift(shoulder, 9, -3), far.handle),
    behind: (
      <>
        <Rail
          points={[
            [45, 224],
            [225, 224],
          ]}
        />
        <Rail
          points={[
            [188, 218],
            [158, 114],
          ]}
          color={frame}
          width={12}
        />
        <circle cx="195" cy="191" r="32" fill={pad} />
        <circle cx="195" cy="191" r="19" fill={frame} />
        {far.rig}
        {near.rig}
      </>
    ),
  };
}

function swim(phase: number): Pose {
  const hip: Point = [124, 136];
  const shoulder: Point = [183, 131];
  const kick = 7 * Math.sin(3 * turn * phase);
  function stroke(p: number, start: Point) {
    // Lead with the elbow above water, with the hand trailing close to the surface.
    const upper = p * 360 + cycle(p, [0, -28, -31, -10, 0, -5, -5, 2]);
    const forearm = cycle(p, [0, 68, 108, 151, 180, 118, 62, 31]);
    return arm(start, upper, forearm);
  }
  return {
    hip,
    shoulder,
    swimming: true,
    headAngle: 95,
    floor: null,
    arm: stroke(phase, shoulder),
    farArm: stroke(phase + 0.5, shift(shoulder, 5, -4)),
    leg: leg(hip, 176 + kick, 176 + 1.6 * kick),
    farLeg: leg(shift(hip, 9, -3), 176 - kick, 176 - 1.6 * kick),
    foreground: (
      <>
        <path
          d="M0 136Q16 127 32 136T64 136T96 136T128 136T160 136T192 136T224 136T256 136V207H0Z"
          fill="#52bfbc"
          opacity=".34"
        />
        <path d="M19 157H55M73 174H109M140 183H162M204 165H231" stroke="#fff" strokeWidth="4" />
      </>
    ),
    transform: "translate(3 0) scale(.96)",
  };
}

function skipping(phase: number): Pose {
  const height = Math.cos(phase * turn);
  const jump = repeat(phase) ** 3;
  const hip: Point = [128, 129 - 19 * jump];
  const shoulder = shift(hip, 0, -60);
  const right = arm(shift(shoulder, 18, 0), 80, 57 + 6 * height);
  const left = arm(shift(shoulder, -18, 0), 100, 123 - 6 * height);
  const y = round(right.end[1] - 112 * height);
  const rope = (
    <path
      d={`M${left.end} C18 ${y},68 ${y},128 ${y} S238 ${y},${right.end}`}
      fill="none"
      stroke={steel}
      strokeWidth="4"
    />
  );
  return {
    hip,
    shoulder,
    frontView: true,
    arm: right,
    farArm: left,
    leg: { joint: [142, 173 - 20 * jump], end: [140, 218 - 23 * jump], shoe: 10 * jump },
    farLeg: { joint: [114, 173 - 20 * jump], end: [116, 218 - 23 * jump], shoe: -10 * jump },
    behind: phase < 0.5 ? rope : null,
    foreground: (
      <>
        {phase >= 0.5 && rope}
        <Rail points={[shift(left.end, 5, -6), shift(left.end, -5, 6)]} color={pad} width={6} />
        <Rail points={[shift(right.end, -5, -6), shift(right.end, 5, 6)]} color={pad} width={6} />
      </>
    ),
    transform: "translate(10 10) scale(.92)",
  };
}

export const cardio = {
  Бег: motion(
    "Атлет бежит, чередуя отталкивание и короткую фазу полёта. Руки согнуты в локтях и движутся в такт шагам.",
    (p) => gait(p, true),
    0,
    1100,
  ),
  Ходьба: motion(
    "Атлет шагает, перенося вес с ноги на ногу. Вперёд одновременно выходят нога и противоположная рука.",
    (p) => gait(p, false),
    0.03,
    1600,
  ),
  "Езда на велосипеде": motion(
    "Наклонив корпус вперёд и держась за руль, атлет поочерёдно нажимает на педали велосипеда.",
    (p) => bike(p, false),
    0.13,
    1450,
  ),
  Велотренажёр: motion(
    "Сидя в седле и держась за рукоятки велотренажёра, атлет вращает педали.",
    (p) => bike(p, true),
    0.13,
    1450,
  ),
  "Эллиптический тренажёр": motion(
    "Стопы движутся по эллипсу вместе с платформами. Руки поочерёдно тянут и толкают рукоятки.",
    elliptical,
    0.05,
    1700,
  ),
  "Гребной тренажёр": motion(
    "Атлет разгибает ноги, отклоняет корпус назад и тянет рукоять к себе. Возвращается в обратном порядке.",
    row,
    0.12,
    2000,
  ),
  Плавание: motion(
    "Кроль на груди. Руки поочерёдно выполняют гребок под водой и возвращаются над водой, ноги движутся вверх и вниз.",
    swim,
    0.11,
    1900,
  ),
  "Прыжки со скакалкой": motion(
    "Атлет вращает скакалку и подпрыгивает на обеих ногах, когда шнур проходит под стопами.",
    skipping,
    0,
    1000,
  ),
};
