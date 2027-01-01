import { pad } from "./equipment";
import { motion, type Motion } from "./pose";

// Preserve the speed of both halves of the lift, holding at the bottom for 1s.
export function paused(lift: Motion, description: string) {
  const duration = lift.duration + 1000;
  return motion(
    description,
    (phase) => {
      const time = phase * duration;
      const half = lift.duration / 2;
      const hold = Math.max(0, Math.min(1000, time - half));
      const pose = lift.pose((time - hold) / lift.duration);
      return {
        ...pose,
        foreground: (
          <>
            {pose.foreground}
            {hold > 0 && hold < 1000 && (
              <g transform="translate(201 65)">
                <circle r="17" fill={pad} />
                <path d="M-5 -7V7M5 -7V7" stroke="#bcf974" strokeWidth="5" />
              </g>
            )}
          </>
        ),
      };
    },
    0.5,
    duration,
  );
}
