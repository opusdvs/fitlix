"use client";

import { useId, useState } from "react";
import { Button } from "../../shared/ui";
import type { Exercise } from "../exercises/api";
import { useExerciseFilters } from "../exercises/exercise-filters";
import type { WorkoutExercise } from "./api";
import { hasResults } from "./blocks";
import { describeCardio } from "./cardio";
import { filled, setParts } from "./sets";
import { WorkoutDialog } from "./workout-dialog";
import styles from "./exercise-replacement.module.css";

type Props = {
  block: WorkoutExercise;
  choice?: Exercise;
  onReplace: (item: Exercise) => void;
  onCancel: () => void;
};

export function ExerciseReplacement({ block, choice, onReplace, onCancel }: Props) {
  const { adding, startAdding } = useExerciseFilters();
  const [confirm, setConfirm] = useState(false);
  const descriptionId = useId();
  const warn = hasResults(block);

  function replace() {
    if (choice && !adding) startAdding(() => onReplace(choice));
  }

  return (
    <div className={styles.panel}>
      <div aria-live="polite">
        <span>Новое упражнение</span>
        <strong>{choice?.name ?? "Выберите из каталога"}</strong>
      </div>
      <Button
        variant="highlight"
        disabled={adding || !choice}
        aria-haspopup={warn ? "dialog" : undefined}
        onClick={() => (warn ? setConfirm(true) : replace())}
      >
        {warn ? "Продолжить" : "Заменить"}
      </Button>
      {confirm && choice && warn && (
        <WorkoutDialog
          title="Заменить упражнение?"
          descriptionId={descriptionId}
          locked={adding}
          close={() => {
            setConfirm(false);
            onCancel();
          }}
          closeLabel="Отмена"
          wide
        >
          <div className={styles.pair}>
            Сейчас <strong>{block.exercise.name}</strong>
            Замена <strong>{choice.name}</strong>
          </div>
          <div id={descriptionId} className={styles.loss}>
            <strong>
              {block.cardio ? "Результат кардио будет удалён" : "Результаты подходов будут удалены"}
            </strong>
            {block.cardio ? (
              <p>
                {describeCardio(block.cardio)}
                {!block.cardio.completed && <small>Не отмечено</small>}
              </p>
            ) : (
              block.sets.filter(filled).map((set) => (
                <p key={set.id}>
                  {setParts(
                    set,
                    block.exercise.type === "strength" && !!block.exercise.isBodyweight,
                    false,
                  ).join("")}
                  <small>{set.completed ? "Выполнен" : "Не отмечен"}</small>
                </p>
              ))
            )}
          </div>
          <p>Результаты не перенесутся. Остальные упражнения останутся на месте.</p>
          <Button className={styles.confirm} disabled={adding} onClick={replace}>
            {block.cardio ? "Заменить и удалить результат" : "Заменить и удалить подходы"}
          </Button>
        </WorkoutDialog>
      )}
    </div>
  );
}
