"use client";

import { useEffect, useRef, useState } from "react";
import { exerciseMotion } from "./motion";
import { Figure } from "./motion/figure";
import styles from "./exercise-list.module.css";

export function PersonalIcon() {
  return (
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
  );
}

export function PlanExerciseIcon({
  exercise,
}: {
  exercise: { name: string; isPersonal?: boolean };
}) {
  const motion = exerciseMotion(exercise);
  const ref = useRef<HTMLSpanElement>(null);
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    if (!motion || !ref.current) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let visible = false;
    let timer: number | undefined;
    function sync() {
      window.clearInterval(timer);
      if (visible && !document.hidden && !reduced.matches) {
        const start = performance.now();
        timer = window.setInterval(() => setElapsed(performance.now() - start), 80);
      } else {
        setElapsed(0);
      }
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    observer.observe(ref.current);
    reduced.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      observer.disconnect();
      reduced.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
      window.clearInterval(timer);
    };
  }, [motion]);

  return (
    <span
      ref={ref}
      role="img"
      aria-label={motion ? `Техника упражнения «${exercise.name}»` : "Личное упражнение"}
      className={`${styles.icon} ${styles.planIcon}`}
    >
      {motion ? (
        <Figure pose={motion.pose((motion.preview + elapsed / motion.duration) % 1)} />
      ) : (
        <PersonalIcon />
      )}
    </span>
  );
}
