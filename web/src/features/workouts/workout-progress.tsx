import type { WorkoutExercise } from "./api";
import { countSets, setLabels } from "./sets";
import styles from "./workout-progress.module.css";

export function WorkoutProgress({ exercises }: { exercises: WorkoutExercise[] }) {
  const { completed, total } = countSets(exercises);
  if (!total) return null;

  const { label, unit } = setLabels(total);
  const count = `${completed} / ${total}`;

  return (
    <svg
      role="progressbar"
      aria-label="Выполненные подходы"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={completed}
      aria-valuetext={`Выполнено ${completed} из ${total} ${unit}`}
      width="4.75rem"
      height="4.75rem"
      textAnchor="middle"
    >
      <g className={styles.ring}>
        <circle cx="50%" cy="50%" r="2.25rem" opacity="0.2" />
        <circle
          cx="50%"
          cy="50%"
          r="2.25rem"
          pathLength="1"
          strokeDasharray={`${completed / total} 1`}
        />
      </g>
      <text
        x="50%"
        y="49%"
        className={styles.count}
        textLength={count.length > 7 ? "76%" : undefined}
        lengthAdjust="spacingAndGlyphs"
      >
        {count}
      </text>
      <text x="50%" y="72%" className={styles.label}>
        {label}
      </text>
    </svg>
  );
}
