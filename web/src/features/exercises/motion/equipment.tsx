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
