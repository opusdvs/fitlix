"use client";

import { useSyncExternalStore } from "react";
import { useServerClockOffset } from "../auth/session-sync";
import { elapsedClock, elapsedSeconds } from "./duration";
import { WorkoutDuration } from "./workout-duration";
import styles from "./workout-duration.module.css";

function subscribe(update: () => void) {
  const timer = window.setInterval(update, 1000);
  document.addEventListener("visibilitychange", update);
  window.addEventListener("pageshow", update);
  return () => {
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", update);
    window.removeEventListener("pageshow", update);
  };
}

type Props = { startedAt: string; date: string; preview?: boolean; header?: boolean };

export function WorkoutClock({ startedAt, date, preview, header }: Props) {
  const offset = useServerClockOffset();
  const timed = date === startedAt.slice(0, 10);
  const start = startedAt.slice(11, 16);
  const seconds = useSyncExternalStore(
    timed ? subscribe : noSubscription,
    () => (timed ? elapsedSeconds(startedAt, Date.now() + offset) : undefined),
    () => undefined,
  );
  if (preview) return <WorkoutDuration startedAt={startedAt} seconds={seconds} preview />;
  if (!timed)
    return (
      <div className={styles.past}>
        <strong>
          Запись задним числом
          {header && (
            <>
              {" "}
              · Ввод с <time dateTime={startedAt}>{start}</time>
            </>
          )}
        </strong>
        Время заполнения дневника не учитывается.
      </div>
    );
  return (
    <div className={styles.clock} role="group" aria-label="Время с начала тренировки">
      <strong>{seconds === undefined ? "--:--:--" : elapsedClock(seconds)}</strong>
      <span>С {header ? <time dateTime={startedAt}>{start}</time> : start}, включая отдых</span>
    </div>
  );
}

function noSubscription() {
  return () => {};
}
