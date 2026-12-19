"use client";

import { ButtonLink, EmptyState } from "../../shared/ui";
import { ExerciseList } from "../exercises/exercise-list";
import { useWorkout } from "./workout";
import styles from "./workout-list.module.css";

export function WorkoutList({ catalogHref }: { catalogHref: string }) {
  const { items, remove } = useWorkout();
  if (!items.length) {
    return (
      <EmptyState
        title="Пока нет упражнений"
        description="Выберите упражнения из каталога или создайте своё."
        action={<ButtonLink href={catalogHref}>Открыть каталог</ButtonLink>}
      />
    );
  }

  return (
    <section className={styles.workout}>
      <h2 id="workout-exercises">Упражнения</h2>
      <p>Список сохранится до перезагрузки страницы. Личные упражнения останутся в каталоге.</p>
      <ExerciseList items={items} labelledBy="workout-exercises" onRemove={remove} />
      <ButtonLink href={catalogHref}>Добавить упражнение</ButtonLink>
    </section>
  );
}
