"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Badge, Button } from "../../shared/ui";
import { Figure } from "./motion/figure";
import type { Motion } from "./motion/pose";
import styles from "./exercise-list.module.css";

type PlanInfo = { category: string; goal: string };

export function PlayIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="1.6" />
      <path d="M10 7.5L17 12L10 16.5Z" fill="currentColor" />
    </svg>
  );
}

export function TechniqueButton({
  name,
  motion,
  className,
  describedBy,
  plan,
  children,
}: {
  name: string;
  motion: Motion;
  className: string;
  describedBy?: string;
  plan?: PlanInfo;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={className}
        aria-haspopup="dialog"
        aria-label={`Показать технику упражнения «${name}»`}
        aria-describedby={describedBy}
        onClick={() => setOpen(true)}
      >
        {children}
      </button>
      {open &&
        createPortal(
          <Playback
            name={name}
            motion={motion}
            plan={plan}
            autoplay={!window.matchMedia("(prefers-reduced-motion: reduce)").matches}
            onClose={() => setOpen(false)}
          />,
          document.body,
        )}
    </>
  );
}

function Playback({
  name,
  motion,
  autoplay,
  plan,
  onClose,
}: {
  name: string;
  motion: Motion;
  autoplay: boolean;
  plan?: PlanInfo;
  onClose: () => void;
}) {
  const titleId = useId();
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
      aria-labelledby={titleId}
      onCancel={(event) => event.stopPropagation()}
      onClose={(event) => {
        // React forwards portal events to the saved plan dialog.
        event.stopPropagation();
        onClose();
      }}
    >
      <header className={styles.heading}>
        <h2 id={titleId}>{name}</h2>
        {plan && <Badge tone="success">{plan.category}</Badge>}
        {plan?.goal && <p>Цель · {plan.goal}</p>}
      </header>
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
