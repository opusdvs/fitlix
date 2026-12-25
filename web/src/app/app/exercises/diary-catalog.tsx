"use client";

import { useRouter } from "next/navigation";
import type { Exercise } from "../../../features/exercises/api";
import { ExerciseCatalog } from "../../../features/exercises/exercise-catalog";
import { validDate, type ActiveWorkout } from "../../../features/workouts/api";
import { useWorkout, useWorkoutList } from "../../../features/workouts/workout";
import { localDateKey } from "../dates";
import { workout, workoutTitle } from "../sections";
import { useToday } from "../use-today";

const dayMonth = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

export function DiaryCatalog({
  items,
  csrfToken,
  fromWorkout,
  initial,
}: {
  items: Exercise[];
  csrfToken: string;
  fromWorkout: boolean;
  initial: ActiveWorkout | null;
}) {
  const router = useRouter();
  const { editor, update, removeFromSelection } = useWorkout();
  const list = useWorkoutList(initial);
  const today = useToday();
  if (!fromWorkout) {
    return (
      <ExerciseCatalog
        items={items}
        csrfToken={csrfToken}
        onUpdate={update}
        onArchive={removeFromSelection}
      />
    );
  }
  const active = editor.active(initial);
  const date = active?.date ?? (today ? localDateKey(today) : "");
  const counts = new Map<string, number>();
  for (const { exercise } of list.items)
    counts.set(exercise.id, (counts.get(exercise.id) ?? 0) + 1);
  function add(exercises: Exercise[]) {
    list.add(exercises);
    router.replace(workout.href);
  }
  return (
    <ExerciseCatalog
      items={items}
      csrfToken={csrfToken}
      selection={{
        counts,
        add,
        workoutName: workoutTitle(active?.name),
        workoutHref: workout.href,
        workoutDate: validDate(date) && (
          <time dateTime={date}>{dayMonth.format(new Date(date)).replace(/\.$/, "")}</time>
        ),
      }}
    />
  );
}
