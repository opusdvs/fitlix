"use client";

import { useEffect, useState } from "react";
import { useSession } from "../../../../../features/auth/session-sync";
import {
  loadHistoryComparison,
  type HistoryComparison,
} from "../../../../../features/workouts/history-comparison";
import { ButtonLink, EmptyState } from "../../../../../shared/ui";
import { summary } from "../../../sections";
import styles from "./history.module.css";

type Props = { workoutId: string; exerciseId: string };

export function ComparisonCard({ workoutId, exerciseId }: Props) {
  const { endSession, sessionSignal } = useSession();
  const [comparison, setComparison] = useState<HistoryComparison | null>(null);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 1024px)");
    let controller: AbortController | undefined;
    function update() {
      controller?.abort();
      if (!desktop.matches) {
        setComparison(null);
        return;
      }
      controller = new AbortController();
      const signal = AbortSignal.any([controller.signal, sessionSignal]);
      void loadHistoryComparison(workoutId, exerciseId, signal).then((result) => {
        if (signal.aborted) return;
        if (result === "unauthorized") return endSession();
        setComparison(result);
      });
    }
    if (desktop.matches) update();
    desktop.addEventListener("change", update);
    return () => {
      desktop.removeEventListener("change", update);
      controller?.abort();
    };
  }, [workoutId, exerciseId, endSession, sessionSignal]);

  if (!comparison) return null;
  return (
    <EmptyState
      variant="hero"
      className={styles.comparison}
      eyebrow={comparison.dates}
      title="2 тренировки"
      description={comparison.description}
      action={
        <ButtonLink
          variant="highlight"
          prefetch={false}
          href={summary.href.replace("[id]", workoutId) + "#" + comparison.anchor}
        >
          Сравнить результаты
        </ButtonLink>
      }
    />
  );
}
