"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Button, Checkbox } from "../../shared/ui";
import type { nextAction } from "./actions";
import type { WorkoutExercise } from "./api";
import { describeCardioGoal } from "./cardio";
import {
  afterSetMark,
  extendRest,
  finishRest,
  remainingSeconds,
  togglePause,
  type Rest,
} from "./rest";
import { canComplete, setParts } from "./sets";
import { WorkoutDialog } from "./workout-dialog";
import styles from "./rest-timer.module.css";

const durations = [30, 60, 90, 120, 180, 300];
const defaults = { seconds: 60, enabled: false };
type Settings = typeof defaults;

function readSettings(key: string): Settings {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null");
    if (durations.includes(saved?.seconds) && typeof saved.enabled === "boolean") return saved;
  } catch {
    // A browser can block local storage.
  }
  return defaults;
}

function clock(seconds: number) {
  return [Math.floor(seconds / 60), seconds % 60].map((n) => String(n).padStart(2, "0")).join(":");
}

export function useRestTimer(userId: string) {
  const key = "fitlix.rest." + userId;
  const [temporary, setTemporary] = useState<Settings | null>(null);
  const [timer, setTimer] = useState<Rest | null>(null);
  const signalled = useRef<Rest | null>(null);

  useEffect(() => {
    if (!timer?.finished || signalled.current === timer) return;
    signalled.current = timer;
    if (document.visibilityState !== "visible") return;
    try {
      navigator.vibrate?.(180);
    } catch {
      // The browser may block vibration. The visual signal stays on screen.
    }
  }, [timer]);

  function settings() {
    return temporary ?? readSettings(key);
  }

  function save(next: Settings) {
    try {
      localStorage.setItem(key, JSON.stringify(next));
      setTemporary(null);
    } catch {
      setTemporary(next);
    }
    if (!next.enabled) setTimer(null);
  }

  function mark(
    workoutId: string,
    blockId: string,
    setId: string,
    previous: boolean,
    completed: boolean,
  ) {
    const { enabled, seconds } = settings();
    const now = Date.now();
    setTimer((current) =>
      afterSetMark(
        current,
        { workoutId, blockId, setId },
        previous,
        completed,
        enabled ? seconds : null,
        now,
      ),
    );
  }

  return { timer, settings, save, mark, setTimer };
}

type Controller = ReturnType<typeof useRestTimer>;

export function RestSettings({ rest }: { rest: Controller }) {
  const [draft, setDraft] = useState<Settings | null>(null);
  const label = useId();
  return (
    <>
      <Button
        className={styles.clock}
        title="Таймер отдыха"
        aria-label="Таймер отдыха"
        aria-haspopup="dialog"
        onClick={() => setDraft(rest.settings())}
      />
      {draft && (
        <WorkoutDialog
          title="Таймер отдыха"
          descriptionId={label}
          locked={false}
          close={() => setDraft(null)}
          closeLabel="Отмена"
        >
          <div className={styles.choices} role="radiogroup" aria-labelledby={label}>
            <p id={label}>Длительность отдыха</p>
            {durations.map((seconds) => (
              <label key={seconds}>
                <input
                  type="radio"
                  name="rest"
                  checked={draft.seconds === seconds}
                  onChange={() => setDraft({ ...draft, seconds })}
                />
                {clock(seconds)}
              </label>
            ))}
          </div>
          <label className={styles.auto}>
            <Checkbox
              checked={draft.enabled}
              onChange={(event) => setDraft({ ...draft, enabled: event.target.checked })}
            />
            Автозапуск после подхода
          </label>
          <Button
            onClick={() => {
              rest.save(draft);
              setDraft(null);
            }}
          >
            Сохранить
          </Button>
        </WorkoutDialog>
      )}
    </>
  );
}

export function RestPanel({
  timer,
  number,
  setTimer,
}: {
  timer: Rest;
  number: number;
  setTimer: Controller["setTimer"];
}) {
  const [seconds, setSeconds] = useState(() => remainingSeconds(timer, Date.now()));
  const paused = timer.pausedAt !== undefined;
  function change(update: typeof togglePause) {
    const now = Date.now();
    setTimer((current) => {
      if (current !== timer) return current;
      return update(timer, now) ?? finishRest(current, timer, now);
    });
  }

  useEffect(() => {
    let timeout: number;
    function tick() {
      const now = Date.now();
      const left = remainingSeconds(timer, now);
      if (!left) {
        setTimer((current) => finishRest(current, timer, now));
        return;
      }
      setSeconds(left);
      if (timer.pausedAt !== undefined) return;
      timeout = window.setTimeout(tick, timer.endsAt - now - (left - 1) * 1000);
    }
    tick();
    return () => window.clearTimeout(timeout);
  }, [timer, setTimer]);
  return (
    <section className={styles.panel} data-paused={paused} aria-label="Отдых">
      <div className={styles.row}>
        <span role="timer">{clock(seconds)}</span>
        <div>
          {paused ? "На паузе" : "Отдых"}
          <small>После подхода {number}</small>
        </div>
        <button type="button" onClick={() => setTimer(null)}>
          Пропустить
        </button>
      </div>
      <div className={styles.track}>
        <div style={{ width: (100 * seconds) / timer.duration + "%" }} />
      </div>
      <div className={styles.controls}>
        <Button variant={paused ? "primary" : "highlight"} onClick={() => change(togglePause)}>
          {paused ? "Продолжить" : "Пауза"}
        </Button>
        <Button variant="secondary" onClick={() => change(extendRest)}>
          +30 секунд
        </Button>
      </div>
    </section>
  );
}

export function FinishedRest({
  block,
  action,
  number,
  onContinue,
}: {
  block: WorkoutExercise;
  action: ReturnType<typeof nextAction>;
  number: number;
  onContinue: () => void;
}) {
  let detail = `Подход ${number} выполнен`;
  let label = "К тренировке";
  if (action && action.setId !== null && block.exercise.type === "strength") {
    const set = block.sets[action.number - 1];
    label = `К подходу ${action.number}`;
    if (!canComplete(set)) detail = "Введите результат";
    else if (set.weightGrams === null) detail = `${set.reps} повт.`;
    else detail = setParts(set, !!block.exercise.isBodyweight, false).join("");
  } else if (action && block.cardio) {
    label = "К кардио";
    detail = describeCardioGoal(block.cardio) || "Введите время";
  }
  return (
    <section className={`${styles.panel} ${styles.finished}`} aria-label="Отдых">
      <div className={styles.row}>
        <strong role="status">Отдых окончен</strong>
        <span>00:00</span>
      </div>
      <div className={styles.controls}>
        <div className={styles.next}>
          <small>{block.exercise.name}</small>
          <span>{detail}</span>
        </div>
        <Button onClick={onContinue}>{label}</Button>
      </div>
    </section>
  );
}
