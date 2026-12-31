import Link from "next/link";
import { useId } from "react";
import styles from "./exercise-actions.module.css";

type Props = {
  name: string;
  label: string;
  locked: boolean;
  replaceHref?: string;
  confirmRemoval: boolean;
  onRemove: () => void;
};

export function ExerciseActions({
  name,
  label,
  locked,
  replaceHref,
  confirmRemoval,
  onRemove,
}: Props) {
  const id = useId();
  return (
    <>
      <button
        type="button"
        className={styles.trigger}
        popoverTarget={id}
        disabled={locked}
        title="Действия упражнения"
        aria-label={`Действия упражнения ${label}`}
      />
      <div id={id} className={styles.actions} popover="auto">
        {replaceHref && !locked && (
          <Link href={replaceHref} prefetch={false} aria-label={`Заменить упражнение ${label}`}>
            Заменить
          </Link>
        )}
        <button
          type="button"
          popoverTarget={id}
          popoverTargetAction="hide"
          disabled={locked}
          aria-label={`Убрать из тренировки «${name}»`}
          aria-haspopup={confirmRemoval ? "dialog" : undefined}
          onClick={onRemove}
        >
          Убрать из тренировки
        </button>
      </div>
    </>
  );
}
