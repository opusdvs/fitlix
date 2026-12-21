"use client";

import { usePathname } from "next/navigation";
import { useWorkout } from "../../../../../features/workouts/workout";
import { Badge, ButtonLink, ErrorState, SkeletonCard } from "../../../../../shared/ui";
import { calendar, summary } from "../../../sections";
import styles from "../results.module.css";

const comparisonError = {
  title: "Итоги недоступны",
  description: "Тренировка сохранена. Не удалось загрузить результаты для сравнения.",
};

export default function SummaryLoading({ onRetry }: { onRetry?: () => void } = {}) {
  const { completionHref } = useWorkout();
  const saved = usePathname() === completionHref;
  return (
    <>
      <header className={styles.header}>
        <div className={styles.row}>
          <h1>{summary.title}</h1>
          {saved && (
            <Badge tone="success" role="status">
              Сохранено
            </Badge>
          )}
        </div>
      </header>
      {onRetry ? (
        <ErrorState
          className={styles.summaryError}
          {...(saved ? comparisonError : { title: summary.error })}
          onRetry={onRetry}
        />
      ) : (
        <div role="status" aria-label="Загрузка итогов" aria-busy="true">
          <SkeletonCard rows={4} />
        </div>
      )}
      <ButtonLink className={styles.back} href={calendar.href} variant="secondary">
        Открыть календарь
      </ButtonLink>
    </>
  );
}
