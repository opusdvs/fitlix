"use client";

import Link from "next/link";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { Exercise } from "./api";
import { Badge, Button, PencilIcon, PlusIcon } from "../../shared/ui";
import { historyHref } from "./history";
import { motions } from "./motion";
import { Figure } from "./motion/figure";
import type { Motion } from "./motion/pose";
import { muscleGroupLabels } from "./muscle-groups";
import styles from "./exercise-list.module.css";

const bodyweightLabel = "Свой вес";

type Selection = {
  counts: ReadonlyMap<string, number>;
  plan?: boolean;
  selectedId: string | null;
  select: (id: string | null) => void;
};

type ListProps = {
  items: Exercise[];
  labelledBy: string;
  selection?: Selection;
  onEdit?: (item: Exercise) => void;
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

export function ExerciseRow({
  item,
  count = 0,
  mode = "catalog",
  cardioCompleted = false,
}: {
  item: Exercise;
  count?: number;
  mode?: "catalog" | "workout";
  cardioCompleted?: boolean;
}) {
  const { name } = item;
  const labelId = useId();
  const [selected, setSelected] = useState<{
    name: string;
    motion: Motion;
    autoplay: boolean;
  } | null>(null);
  const motion = item.isPersonal ? undefined : motions.get(name);
  const groupId = item.type === "strength" ? labelId : undefined;
  const bodyweight = item.type === "strength" && item.isBodyweight;
  const badgeId =
    mode === "workout" && (bodyweight || item.type === "cardio") ? `${labelId}-badge` : undefined;
  const label = (
    <span className={styles.label}>
      <span className={styles.title}>
        <strong>{name}</strong>
        {badgeId && (
          <Badge
            id={badgeId}
            className={styles.tag}
            tone={bodyweight || cardioCompleted ? "success" : "neutral"}
          >
            {bodyweight ? bodyweightLabel : cardioCompleted ? "Готово" : "Кардио"}
          </Badge>
        )}
      </span>
      {count > 0 && <small>В тренировке ×{count}</small>}
      {item.isPersonal && <Badge className={styles.personal}>Личное</Badge>}
      {item.type === "strength" && (
        <small id={groupId}>
          {bodyweight && mode === "catalog" && `${bodyweightLabel} · `}
          {muscleGroupLabels[item.muscleGroup]}
        </small>
      )}
    </span>
  );
  return (
    <>
      {motion ? (
        <button
          type="button"
          className={styles.row}
          aria-haspopup="dialog"
          aria-label={`Показать технику упражнения «${name}»`}
          aria-describedby={[badgeId, groupId].filter(Boolean).join(" ") || undefined}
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

      {selected && <Playback {...selected} onClose={() => setSelected(null)} />}
    </>
  );
}

export function ExerciseList({ items, labelledBy, selection, onEdit }: ListProps) {
  return (
    <ul className={styles.list} aria-labelledby={labelledBy}>
      {items.map((item) => {
        const { id, name } = item;
        const selected = selection?.selectedId === id;
        if (selection?.plan) {
          const count = selection.counts.get(id);
          const countId = `${labelledBy}-${id}-count`;
          return (
            <li key={id}>
              <button
                type="button"
                className={styles.choice}
                aria-label={`Выбрать упражнение «${name}»`}
                aria-pressed={selected}
                aria-describedby={count ? countId : undefined}
                onClick={() => selection.select(selected ? null : id)}
              >
                <span className={styles.label}>
                  <strong>{name}</strong>
                  {item.type === "strength" && (
                    <small>
                      {item.isBodyweight && `${bodyweightLabel} · `}
                      {muscleGroupLabels[item.muscleGroup]}
                    </small>
                  )}
                  {item.isPersonal && <Badge className={styles.personal}>Личное</Badge>}
                  {count && <small id={countId}>В плане ×{count}</small>}
                </span>
                {selected ? (
                  <Badge tone="success">Выбрано</Badge>
                ) : (
                  <span className={styles.plus}>
                    <PlusIcon />
                  </span>
                )}
              </button>
            </li>
          );
        }
        return (
          <li key={id}>
            <ExerciseRow item={item} count={selection?.counts.get(id)} />
            {!selection && (
              <Link
                href={historyHref(id)}
                className={styles.history}
                prefetch={false}
                aria-label={`История упражнения «${name}»`}
              >
                История
              </Link>
            )}
            {item.isPersonal && onEdit && (
              <Button
                variant="secondary"
                className={styles.action}
                title="Изменить"
                aria-label={`Изменить упражнение «${name}»`}
                aria-haspopup="dialog"
                onClick={() => onEdit(item)}
              >
                <PencilIcon />
              </Button>
            )}
            {selection && (
              <Button
                variant="secondary"
                className={selected ? styles.selected : styles.action}
                aria-label={`Выбрать упражнение «${name}»`}
                aria-pressed={selected}
                aria-description={
                  selection.counts.has(id) ? `В тренировке ×${selection.counts.get(id)}` : undefined
                }
                onClick={() => selection.select(selected ? null : id)}
              >
                {selected ? <Badge tone="success">Выбрано</Badge> : <PlusIcon />}
              </Button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
