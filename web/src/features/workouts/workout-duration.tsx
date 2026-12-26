import type { ReactNode } from "react";
import { backdatedNote, durationLabel, workoutInterval } from "./duration";
import styles from "./workout-duration.module.css";

type Props = {
  startedAt?: string;
  seconds?: number;
  children?: ReactNode;
  preview?: boolean;
};

export function WorkoutDuration({ startedAt, seconds, children, preview }: Props) {
  return (
    <div className={preview ? styles.preview : styles.result}>
      {children}
      <div className={styles.row}>
        <div>
          Длительность
          {preview && !startedAt && <div className={styles.interval}>{backdatedNote}</div>}
          {startedAt && seconds !== undefined && (
            <div className={styles.interval}>
              {workoutInterval(startedAt, seconds)} · включая отдых
            </div>
          )}
        </div>
        <strong>{durationLabel(seconds)}</strong>
      </div>
    </div>
  );
}
