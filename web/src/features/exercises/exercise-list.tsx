"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Exercise } from "./api";
import { Badge, Button } from "../../shared/ui";
import { motions } from "./motion";
import { Figure } from "./motion/figure";
import type { Motion } from "./motion/pose";
import { muscleGroupLabels } from "./muscle-groups";
import styles from "./exercise-list.module.css";

export type Selection = {
  selected: Set<string>;
  add: (item: Exercise) => void;
};

export type ManagementAction = { kind: "edit" | "delete"; item: Exercise };

type ListProps = {
  items: Exercise[];
  labelledBy: string;
  selection?: Selection;
  onManage?: (action: ManagementAction) => void;
  onRemove?: (id: string) => void;
};

function Playback({
  name,
  motion,
  autoplay,
  onClose,
}: {
  name: string;
  motion: Motion;
  autoplay: boolean;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [status, setStatus] = useState(autoplay ? "playing" : "ready");
  const playing = status === "playing";
  const [elapsed, setElapsed] = useState(0);

  useLayoutEffect(() => {
    dialog.current?.showModal();
  }, []);

  useEffect(() => {
    if (!playing) return;
    let previous: number | undefined;
    let frame: number;
    function tick(now: number) {
      const delta = now - (previous ?? now);
      previous = now;
      setElapsed((time) => time + delta);
      frame = requestAnimationFrame(tick);
    }
    function syncVisibility() {
      cancelAnimationFrame(frame);
      previous = undefined;
      if (!document.hidden) frame = requestAnimationFrame(tick);
    }
    syncVisibility();
    document.addEventListener("visibilitychange", syncVisibility);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", syncVisibility);
    };
  }, [playing]);

  const phase = (elapsed / motion.duration) % 1;
  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-labelledby="exercise-name"
      onClose={onClose}
    >
      <h2 id="exercise-name">{name}</h2>
      <div className={styles.stage} role="img" aria-label={motion.description}>
        <Figure pose={motion.pose(phase)} />
      </div>
      <div className={styles.actions}>
        <Button onClick={() => setStatus(playing ? "paused" : "playing")}>
          {playing ? "Пауза" : status === "paused" ? "Продолжить" : "Воспроизвести"}
        </Button>
        <Button variant="secondary" onClick={() => dialog.current?.close()}>
          Закрыть
        </Button>
      </div>
    </dialog>
  );
}

export function ExerciseList({ items, labelledBy, selection, onManage, onRemove }: ListProps) {
  const [selected, setSelected] = useState<{
    name: string;
    motion: Motion;
    autoplay: boolean;
  } | null>(null);
  return (
    <>
      <ul className={styles.list} aria-labelledby={labelledBy}>
        {items.map((item) => {
          const { id, name } = item;
          const motion = item.isPersonal ? undefined : motions.get(name);
          const added = selection?.selected.has(id);
          const groupId = item.type === "strength" ? `exercise-group-${id}` : undefined;
          const label = (
            <span className={styles.label}>
              <strong>{name}</strong>
              {item.isPersonal && <Badge className={styles.personal}>Личное</Badge>}
              {item.type === "strength" && (
                <small id={groupId}>{muscleGroupLabels[item.muscleGroup]}</small>
              )}
            </span>
          );
          return (
            <li key={id}>
              {motion ? (
                <button
                  type="button"
                  className={styles.row}
                  aria-haspopup="dialog"
                  aria-label={`Показать технику упражнения «${name}»`}
                  aria-describedby={groupId}
                  onClick={() =>
                    setSelected({
                      name,
                      motion,
                      autoplay: !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
                    })
                  }
                >
                  <span className={styles.icon}>
                    <Figure pose={motion.pose(motion.preview)} />
                  </span>
                  {label}
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="1.6" />
                    <path d="M10 7.5L17 12L10 16.5Z" fill="currentColor" />
                  </svg>
                </button>
              ) : (
                <div className={styles.row}>
                  <span className={styles.icon}>
                    <svg
                      viewBox="0 0 56 56"
                      aria-hidden="true"
                      fill="none"
                      stroke="currentColor"
                      strokeLinecap="round"
                      strokeWidth="4"
                    >
                      <path d="M10 28H20L25 16L31 40L36 28H46" />
                    </svg>
                  </span>
                  {label}
                </div>
              )}
              {item.isPersonal && onManage && (
                <>
                  <Button
                    variant="secondary"
                    className={styles.action}
                    title="Изменить"
                    aria-label={`Изменить упражнение «${name}»`}
                    aria-haspopup="dialog"
                    onClick={() => onManage({ kind: "edit", item })}
                  >
                    <svg
                      width="20"
                      height="20"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M4 16 16.5 3.5a2.83 2.83 0 0 1 4 4L8 20l-5 1 1-5ZM14 6l4 4" />
                    </svg>
                  </Button>
                  <Button
                    className={`${styles.action} ${styles.deleteButton}`}
                    title="Удалить"
                    aria-label={`Удалить упражнение «${name}»`}
                    aria-haspopup="dialog"
                    onClick={() => onManage({ kind: "delete", item })}
                  >
                    <svg
                      width="20"
                      height="20"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M3 6h18M9 6V3h6v3M5 6l1 13a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-13M10 10v7m4-7v7" />
                    </svg>
                  </Button>
                </>
              )}
              {selection && (
                <Button
                  variant="secondary"
                  className={styles.action}
                  aria-label={
                    added ? `Уже в тренировке «${name}»` : `Добавить в тренировку «${name}»`
                  }
                  disabled={added}
                  onClick={() => selection.add(item)}
                >
                  <svg
                    width="22"
                    height="22"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d={added ? "M4 13l5 5L20 6" : "M5 12h14M12 5v14"} />
                  </svg>
                </Button>
              )}
              {onRemove && (
                <Button
                  variant="secondary"
                  className={styles.action}
                  aria-label={`Убрать из тренировки «${name}»`}
                  onClick={() => onRemove(id)}
                >
                  <svg
                    width="22"
                    height="22"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    aria-hidden="true"
                  >
                    <path d="M6 6l12 12M6 18L18 6" />
                  </svg>
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {selected && <Playback {...selected} onClose={() => setSelected(null)} />}
    </>
  );
}
