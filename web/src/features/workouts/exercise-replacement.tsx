"use client";

import { useId, useState } from "react";
import { Button } from "../../shared/ui";
import type { WorkoutExercise } from "./api";
import { hasResults } from "./blocks";
import { describeCardio } from "./cardio";
import { filled, setParts } from "./sets";
import { WorkoutDialog } from "./workout-dialog";
import styles from "./exercise-replacement.module.css";

type Props = {
  block: WorkoutExercise;
  choice?: string;
  pending: boolean;
  onReplace: () => void;
  onCancel: () => void;
};

export function ExerciseReplacement({ block, choice, pending, onReplace, onCancel }: Props) {
  const [confirm, setConfirm] = useState(false);
  const descriptionId = useId();
  const warn = hasResults(block);

  return (
    <div className={styles.panel}>
      <div aria-live="polite">
        <span>Новое упражнение</span>
        <strong>{choice ?? "Выберите из каталога"}</strong>
      </div>
      <Button
        variant="highlight"
        disabled={pending || !choice}
        aria-haspopup={warn ? "dialog" : undefined}
        onClick={() => (warn ? setConfirm(true) : onReplace())}
      >
        {warn ? "Продолжить" : "Заменить"}
      </Button>
      {confirm && choice && warn && (
        <WorkoutDialog
          title="Заменить упражнение?"
          descriptionId={descriptionId}
          locked={pending}
          close={() => {
            setConfirm(false);
            onCancel();
          }}
          closeLabel="Отмена"
          wide
        >
          <div className={styles.pair}>
            Сейчас <strong>{block.exercise.name}</strong>
            Замена <strong>{choice}</strong>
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
          <Button className={styles.confirm} disabled={pending} onClick={onReplace}>
            {block.cardio ? "Заменить и удалить результат" : "Заменить и удалить подходы"}
          </Button>
        </WorkoutDialog>
      )}
    </div>
  );
}
