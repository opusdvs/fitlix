"use client";

import { usePathname } from "next/navigation";
import { EmptyState, ErrorState } from "../../shared/ui";
import { PlanHeader, WorkoutHeader } from "./diary-shell";
import { ProfileError } from "./profile/profile-error";
import { editPlan, home, newPlan, profile, sectionFor, workout } from "./sections";
import styles from "./layout.module.css";

export default function DiaryError({ retry }: { retry: () => void }) {
  const section = sectionFor(usePathname());
  if (section === profile) return <ProfileError onRetry={retry} />;

  return (
    <>
      {section === workout && <WorkoutHeader />}
      {section === newPlan && <PlanHeader />}
      {section === editPlan && <PlanHeader name={editPlan.title} />}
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
