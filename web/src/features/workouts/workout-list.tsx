"use client";

import type { ReactNode } from "react";
import { ButtonLink, EmptyState } from "../../shared/ui";
import { ExerciseList } from "../exercises/exercise-list";
import { useWorkout } from "./workout";
import styles from "./workout-list.module.css";

export function WorkoutList({
  catalogHref,
  startAction,
}: {
  catalogHref: string;
  startAction?: ReactNode;
}) {
  const { items, remove } = useWorkout();
  if (!items.length) {
    return (
      <EmptyState
        title="Пока нет упражнений"
        description={
          startAction
            ? "Начните тренировку или сначала выберите упражнения из каталога."
            : "Выберите упражнения из каталога или создайте своё."
        }
        action={
          <>
            {startAction}
            <ButtonLink href={catalogHref} variant={startAction ? "secondary" : "primary"}>
              Открыть каталог
            </ButtonLink>
          </>
        }
      />
    );
  }

  return (
    <section className={styles.workout}>
      {startAction}
      <h2 id="workout-exercises">Упражнения</h2>
      <p>После перезагрузки страницы список очистится. Личные упражнения останутся в каталоге.</p>
      <ExerciseList items={items} labelledBy="workout-exercises" onRemove={remove} />
      <ButtonLink href={catalogHref}>Добавить упражнение</ButtonLink>
    </section>
  );
}
