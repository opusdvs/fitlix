"use client";

import { usePathname } from "next/navigation";
import { EmptyState, ErrorState } from "../../shared/ui";
import { WorkoutHeader } from "./diary-shell";
import { home, sectionFor, workout } from "./sections";
import styles from "./layout.module.css";

export default function DiaryError({ retry }: { retry: () => void }) {
  const section = sectionFor(usePathname());

  return (
    <>
      {section === workout && <WorkoutHeader />}
      <ErrorState title={section.error} onRetry={retry} />
      {section === home && (
        <div className={styles.errorDetails}>
          <EmptyState
            title="Данные недоступны"
            description="После загрузки вы увидите тренировки за неделю и последнюю запись."
          />
        </div>
      )}
    </>
  );
}
