import {
  angle,
  length,
  round,
  polar,
  offset,
  shift,
  type Leg,
  type Limb,
  type Point,
  type Pose,
} from "./pose";

const ink = "#143d35";
const dark = "#102d2b";
const lime = "#bcf974";
const skin = "#db8656";
const shade = "#a95637";

function axis(start: Point, end: Point) {
  return `translate(${start}) rotate(${round(angle(start, end) - 90)}) scale(1 ${round(length(start, end) / 40)})`;
}

function Arm({ start, limb, far }: { start: Point; limb: Limb; far?: boolean }) {
  const { joint, end } = limb;
  return (
    <g fill={far ? shade : skin}>
      <path transform={axis(start, joint)} d="M-9 0A9 9 0 0 1 9 0Q9 21 6 40H-6Q-10 15 -9 0" />
      <circle cx={joint[0]} cy={joint[1]} r="6" />
      <path
        transform={axis(joint, end)}
        d="M-6 0H6Q9 10 4 33L5.5 39A5.5 6 0 0 1 -5.5 39L-4 33Q-9 15 -6 0"
      />
      <path transform={axis(joint, end)} fill={far ? dark : ink} d="M-5 26H5V31H-5Z" />
    </g>
  );
}

function LegShape({
  start,
  limb,
  far,
  mirror,
  swimming,
}: {
  start: Point;
  limb: Leg;
  far?: boolean;
  mirror?: boolean;
  swimming?: boolean;
}) {
  const { joint, end, shoe } = limb;
  return (
    <g fill={far ? shade : skin}>
      <g transform={axis(start, joint)}>
        <path d="M-12 0H12Q14 15 7 40H-7Z" />
        <path fill={far ? dark : ink} d="M-14 0A14 12 0 0 1 14 0L13 28H-12Z" />
        {!far && <path fill="#35765f" d="M-11 0H-7L-6 28H-10Z" />}
      </g>
      <circle cx={joint[0]} cy={joint[1]} r="7" />
      <g transform={axis(joint, end)}>
        <path d="M-7 0H7L5 40H-5C-5 24 -13 17 -7 0" />
        {!swimming && <path fill={far ? "#9ab9ac" : "#fcfffa"} d="M-7 25H6V40H-5Z" />}
        {!swimming && <path fill={ink} d="M-7 27H6V29H-7Z" />}
      </g>
      {swimming ? (
        <path transform={`translate(${end})`} d="M3 -5H-15Q-22 0 -15 3L3 5Z" />
      ) : (
        <g transform={`translate(${end}) rotate(${round(shoe)}) scale(${mirror ? -1 : 1} 1)`}>
          <path fill={far ? dark : ink} d="M-7 -3L1 -1L6 -4L13 1L21 4Q24 5 23 10H-8Z" />
          <path fill={far ? "#70ab76" : lime} d="M-8 7H23V10H-8ZM-3 2L8 -2L11 0L-3 5Z" />
        </g>
      )}
    </g>
  );
}

function Torso({ hip, shoulder, headAngle, frontView }: Pose) {
  const lean = round(angle(hip, shoulder) + 90);
  return (
    <>
      <g transform={`translate(${shoulder}) rotate(${round(headAngle ?? lean)})`}>
        <path fill={shade} d="M-7 -22H6L7 3H-8Z" />
        {frontView ? (
          <>
            <path fill={skin} d="M-12 -27Q-12 -39 0 -39T12 -27L10 -18Q0 -5 -10 -18Z" />
            <path fill={dark} d="M-12 -22Q-20 -43 1 -41Q18 -42 12 -22L8 -30H-8Z" />
          </>
        ) : (
          <>
            <path
              fill={skin}
              d="M-11 -26Q-11 -39 2 -38Q13 -37 13 -28L16 -23L13 -22L12 -16Q11 -12 3 -14L-9 -21Z"
            />
            <path
              fill={dark}
              d="M-11 -18Q-22 -41 -1 -41Q4 -42 16 -38Q15 -29 4 -31L1 -24Q-4 -28 -4 -22L-7 -17Z"
            />
          </>
        )}
      </g>
      <g
        transform={`translate(${shoulder}) rotate(${lean}) scale(${frontView ? 1.4 : 1} ${round(length(hip, shoulder) / 60)})`}
      >
        <path
          fill={lime}
          stroke={ink}
          strokeWidth="1.8"
          d="M-7 -7Q-18 -4 -16 11L-13 51H13Q11 39 16 24Q22 2 7 -6Q0 3 -7 -7Z"
        />
        <path fill="#65bb79" d="M-14 5L-9 21L-6 46H-12Z" />
        <path fill={ink} d="M-13 32L15 21L14 27L-13 38ZM-14 46H13L14 62H-14Z" />
      </g>
    </>
  );
}

export function Figure({ pose }: { pose: Pose }) {
  const { hip, shoulder, arm, leg, frontView, floor = 228 } = pose;
  const farHip = frontView ? shift(hip, -10, 0) : shift(hip, 9, -3);
  const tilt = angle(hip, shoulder) + 90;
  const farShoulder = frontView ? polar(shoulder, tilt + 180, 18) : shift(shoulder, 9, -3);
  return (
    <svg viewBox="0 0 256 256" aria-hidden="true" focusable="false">
      <g transform={pose.transform} strokeLinecap="round" strokeLinejoin="round">
        {floor !== null && <ellipse cx="128" cy={floor} rx="99" ry="5" fill="#c6dcd0" />}
        {pose.behind}
        <LegShape
          start={farHip}
          limb={pose.farLeg ?? { ...offset(leg, 12, -3), shoe: leg.shoe }}
          far
          mirror={frontView}
          swimming={pose.swimming}
        />
        <Arm start={farShoulder} limb={pose.farArm ?? offset(arm, 12, -3)} far />
        <Torso {...pose} />
        <LegShape start={frontView ? shift(hip, 10, 0) : hip} limb={leg} swimming={pose.swimming} />
        <Arm start={frontView ? polar(shoulder, tilt, 18) : shoulder} limb={arm} />
        {pose.foreground}
      </g>
    </svg>
  );
}
