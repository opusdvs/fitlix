"use client";

import { useRouter } from "next/navigation";
import type { CatalogData, Exercise } from "../../../features/exercises/api";
import { ExerciseCatalog } from "../../../features/exercises/exercise-catalog";
import { ExerciseReplacement } from "../../../features/workouts/exercise-replacement";
import { ButtonLink, EmptyState } from "../../../shared/ui";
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
  data,
  csrfToken,
  fromWorkout,
  replacement,
  initial,
}: {
  data: CatalogData;
  csrfToken: string;
  fromWorkout: boolean;
  replacement?: { workoutId: string; blockId: string };
  initial: ActiveWorkout | null;
}) {
  const router = useRouter();
  const { editor, update, removeFromSelection } = useWorkout();
  const list = useWorkoutList(initial);
  const today = useToday();
  if (!fromWorkout) {
    return (
      <ExerciseCatalog
        data={data}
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
  if (replacement) {
    const index =
      active?.id === replacement.workoutId
        ? active.exercises.findIndex((block) => block.id === replacement.blockId)
        : -1;
    const block = active?.exercises[index];
    if (!block || editor.status === "conflict" || editor.status === "missing") {
      return (
        <EmptyState
          title="Упражнение недоступно для замены"
          description="Вернитесь к тренировке и проверьте список упражнений."
          action={<ButtonLink href={workout.href}>Вернуться к тренировке</ButtonLink>}
        />
      );
    }
    return (
      <ExerciseCatalog
        data={data}
        csrfToken={csrfToken}
        selection={{
          counts,
          workoutHref: workout.href,
          current: block.exercise,
          position: index + 1,
          total: list.items.length,
          replace: (item) => {
            list.replace(block, item);
            router.replace(workout.href);
          },
          renderReplacement: (props) => (
            <ExerciseReplacement
              block={block}
              {...props}
              onCancel={() => router.replace(workout.href)}
            />
          ),
        }}
      />
    );
  }
  function add(exercises: Exercise[]) {
    list.add(exercises);
    router.replace(workout.href);
  }
  return (
    <ExerciseCatalog
      data={data}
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
