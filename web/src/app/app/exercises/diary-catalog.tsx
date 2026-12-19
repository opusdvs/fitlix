"use client";

import { useRouter } from "next/navigation";
import type { Exercise } from "../../../features/exercises/api";
import { ExerciseCatalog } from "../../../features/exercises/exercise-catalog";
import { useWorkout } from "../../../features/workouts/workout";
import { workout } from "../sections";

export function DiaryCatalog({
  items,
  csrfToken,
  fromWorkout,
}: {
  items: Exercise[];
  csrfToken: string;
  fromWorkout: boolean;
}) {
  const router = useRouter();
  const draft = useWorkout();
  if (!fromWorkout) {
    return (
      <ExerciseCatalog
        items={items}
        csrfToken={csrfToken}
        onUpdate={draft.update}
        onDelete={draft.remove}
      />
    );
  }
  const selected = new Set(draft.items.map((item) => item.id));
  function add(item: Exercise) {
    draft.add(item);
    router.replace(workout.href);
  }
  return <ExerciseCatalog items={items} csrfToken={csrfToken} selection={{ selected, add }} />;
}
