"use client";

import { useEffect, useState } from "react";
import { useSession } from "../../../../features/auth/session-sync";
import { loadCatalog, type CatalogData, type Exercise } from "../../../../features/exercises/api";
import { ExerciseCatalog } from "../../../../features/exercises/exercise-catalog";
import { ExerciseFilters } from "../../../../features/exercises/exercise-filters";
import type { Profile } from "../../../../features/profile/api";
import type { EditableBlock } from "../../../../features/workouts/api";
import { ErrorState, SkeletonCard } from "../../../../shared/ui";
import { PlanCatalogHeader } from "../../diary-shell";
import { exercises, newPlan } from "../../sections";
import { shortDate } from "../../dates";

type Props = {
  user: Profile;
  csrfToken: string;
  name: string;
  date: string;
  items: EditableBlock[];
  add: (exercises: Exercise[]) => void;
  close: () => void;
};

export function PlanPicker({ user, csrfToken, name, date, items, add, close }: Props) {
  const { endSession, sessionSignal } = useSession();
  const [catalog, setCatalog] = useState<CatalogData | "unavailable" | null>(null);
  const loading = catalog === null;

  useEffect(() => {
    if (!loading) return;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, sessionSignal]);
    void loadCatalog(signal).then((result) => {
      if (signal.aborted) return;
      if (result === "unauthorized") return endSession();
      setCatalog(result);
    });
    return () => controller.abort();
  }, [loading, endSession, sessionSignal]);

  useEffect(() => {
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape" && !document.querySelector("dialog[open]")) close();
    }
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [close]);

  const counts = new Map<string, number>();
  for (const { exercise } of items) counts.set(exercise.id, (counts.get(exercise.id) ?? 0) + 1);

  return (
    <>
      <PlanCatalogHeader user={user} close={close} />
      <ExerciseFilters>
        {catalog === null ? (
          <div role="status" aria-label="Загрузка упражнений" aria-busy="true">
            <SkeletonCard rows={3} />
          </div>
        ) : catalog === "unavailable" ? (
          <ErrorState title={exercises.error} onRetry={() => setCatalog(null)} />
        ) : (
          <ExerciseCatalog
            data={catalog}
            csrfToken={csrfToken}
            selection={{
              counts,
              add,
              closePlan: close,
              workoutName: name.trim() || newPlan.title,
              workoutDate: date && (
                <time dateTime={date}>{shortDate(new Date(date + "T00:00:00"))}</time>
              ),
            }}
          />
        )}
      </ExerciseFilters>
    </>
  );
}
