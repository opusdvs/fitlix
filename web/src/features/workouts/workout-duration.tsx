import type { ReactNode } from "react";
import { backdatedNote, durationLabel, workoutInterval } from "./duration";
import styles from "./workout-duration.module.css";

type Props = {
  startedAt?: string;
  seconds?: number;
  children?: ReactNode;
  footer?: ReactNode;
  preview?: boolean;
};

export function WorkoutDuration({ startedAt, seconds, children, footer, preview }: Props) {
  return (
    <div className={preview ? styles.preview : styles.result} data-compact={!!footer}>
      {children}
      <div className={styles.row}>
        <div>
          {(!footer || !startedAt) && "Длительность"}
          {preview && !startedAt && <div className={styles.interval}>{backdatedNote}</div>}
          {startedAt && seconds !== undefined && (
            <div className={styles.interval}>
              {workoutInterval(startedAt, seconds)} · включая отдых
            </div>
          )}
        </div>
        <strong>{durationLabel(seconds)}</strong>
      </div>
      {footer}
    </div>
  );
}
