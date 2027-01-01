import { shift, type Point } from "./pose";

export const steel = "#52766e";
export const frame = "#86a69b";
export const pad = "#1a3938";

export function Rail({
  points,
  width = 8,
  color = steel,
}: {
  points: Point[];
  width?: number;
  color?: string;
}) {
  return <polyline points={points.join(" ")} fill="none" stroke={color} strokeWidth={width} />;
}

export function Barbell({ at, far, radius = 23 }: { at: Point; far?: boolean; radius?: number }) {
  const centre = shift(at, far ? 30 : -17, far ? -6 : 4);
  return (
    <g>
      <Rail points={[at, centre]} color={steel} width={7} />
      <g transform={`translate(${centre}) scale(${radius / 23})`}>
        <circle r="23" fill={far ? steel : pad} />
        <circle r="18" stroke={far ? frame : steel} fill="none" strokeWidth="2" />
        <circle r="8" fill="#bcf974" />
        <circle r="4" fill={pad} />
      </g>
    </g>
  );
}

export function Dumbbell({ at, tilt = -12 }: { at: Point; tilt?: number }) {
  return (
    <g transform={`translate(${at}) rotate(${tilt})`}>
      <path d="M-17 0H17" stroke={steel} strokeWidth="5" />
      <path d="M-10 -7V7M10 -7V7" stroke={pad} strokeWidth="8" />
      <path d="M-11 -7V7M9 -7V7" stroke={steel} strokeWidth="1.5" />
      <circle r="4.5" fill="#db8656" />
    </g>
  );
}

export function Bench({ from, to, floor = 228 }: { from: Point; to: Point; floor?: number }) {
  return (
    <g>
      {[from, to].map(([x, y], i) => {
        const post = x + (i ? -10 : 10);
        return (
          <g key={i}>
            <Rail
              points={[
                [post, y + 2],
                [post, floor - 3],
              ]}
              color={frame}
            />
            <Rail
              points={[
                [post - 10, floor - 3],
                [post + 10, floor - 3],
              ]}
              color={steel}
              width={6}
            />
          </g>
        );
      })}
      <Rail points={[from, to]} color={pad} width={14} />
    </g>
  );
}

export function stack(x: number, lift: number) {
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

// The bar and its plates as seen from the front.
export function Crossbar({ y, grip }: { y: number; grip: number }) {
  return (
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
      <circle cx={128 + grip} r="5" fill="#db8656" />
      <circle cx={128 - grip} r="5" fill="#a95637" />
    </g>
  );
}

export function Guides({ left, right, top = 23 }: { left: number; right: number; top?: number }) {
  return (
    <g>
      <Rail
        points={[
          [left, 224],
          [left, top],
          [right, top],
          [right, 224],
        ]}
        color={frame}
      />
      {[left, right].map((x) => (
        <g key={x}>
          <path d={`M${x} ${top}V221`} stroke={steel} strokeWidth="3" />
          <Rail
            points={[
              [x - 12, 224],
              [x + 12, 224],
            ]}
          />
        </g>
      ))}
    </g>
  );
}

export function Cable({
  x,
  pulley,
  to,
  lift,
}: {
  x: number;
  pulley: Point;
  to: Point;
  lift: number;
}) {
  const [px, py] = pulley;
  return (
    <g>
      {stack(x, lift)}
      <Rail points={[[x, py], pulley]} color={frame} />
      <Rail points={[[x, 154 - lift], [x, 30], [px, 30], pulley, to]} width={3} color={pad} />
      <circle cx={px} cy={py} r="9" fill={steel} />
      <circle cx={px} cy={py} r="4" fill={pad} />
    </g>
  );
}
