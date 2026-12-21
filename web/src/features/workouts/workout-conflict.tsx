"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { Button } from "../../shared/ui";
import type { ActiveWorkout } from "./api";
import { compareWorkouts, type Difference, type WorkoutComparison } from "./compare-workouts";
import { useWorkout } from "./workout";
import styles from "./workout-conflict.module.css";

export function ConflictNotice() {
  const multiple = !!useWorkout().editor.alternatives?.length;
  return (
    <div role="alert" className={styles.notice}>
      {multiple
        ? "На устройстве осталось несколько черновиков"
        : "Запись изменена на другом устройстве"}
      <p>
        {multiple
          ? "Сравните черновики перед выбором версии."
          : "Сверьте изменения перед сохранением."}
      </p>
    </div>
  );
}

function comparisonValue(parts: string[], other: string[]) {
  return parts.map((part, i) => (part === other[i] ? part : <strong key={i}>{part}</strong>));
}

export function ComparisonCards({ rows }: { rows: Difference[] }) {
  if (!rows.length) return null;
  return (
    <div className={styles.cards}>
      {rows.map(({ title, device, account }, index) => (
        <div className={styles.card} key={index}>
          <h3>{title}</h3>
          <dl>
            <div>
              <dt>На устройстве</dt>
              <dd>{comparisonValue(device, account)}</dd>
            </div>
            <div>
              <dt>В аккаунте</dt>
              <dd>{comparisonValue(account, device)}</dd>
            </div>
          </dl>
        </div>
      ))}
    </div>
  );
}

function AllChanges({ comparison }: { comparison: WorkoutComparison }) {
  const { details, blocks, accountOnly } = comparison;
  if (!details.length && !blocks.size && !accountOnly.length) return <p>Версии совпадают.</p>;
  return (
    <>
      <ComparisonCards rows={details} />
      {Array.from(blocks, ([id, rows]) => (
        <ComparisonCards key={id} rows={rows} />
      ))}
      <ComparisonCards rows={accountOnly} />
    </>
  );
}

type ReviewProps = {
  comparison: WorkoutComparison;
  confirmed: ActiveWorkout;
  valid: boolean;
};

export function ReviewChanges(props: ReviewProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button aria-haspopup="dialog" onClick={() => setOpen(true)}>
        Сверить изменения
      </Button>
      {open && <ConflictDialog {...props} close={() => setOpen(false)} />}
    </>
  );
}

function ConflictDialog({
  comparison,
  confirmed,
  valid,
  close,
}: ReviewProps & { close: () => void }) {
  const { editor } = useWorkout();
  const { alternatives } = editor;
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);

  useLayoutEffect(() => {
    dialog.current?.showModal();
    title.current?.focus();
  }, []);

  function resolve(keepDraft: boolean) {
    dialog.current?.close();
    editor.resolve(keepDraft);
  }

  return (
    <dialog ref={dialog} className={styles.dialog} aria-labelledby="review-title" onClose={close}>
      <h2 id="review-title" ref={title} tabIndex={-1}>
        Сверить изменения
      </h2>
      <p>Выберите версию всей тренировки. Остальные варианты будут удалены.</p>
      {!!alternatives?.length && <h3>Текущий черновик</h3>}
      <AllChanges comparison={comparison} />
      {alternatives?.map((draft, index) => {
        const number = alternatives.length > 1 ? " " + (index + 1) : "";
        return (
          <section key={index} className={styles.alternative}>
            <h3>Другой черновик{number}</h3>
            <AllChanges comparison={compareWorkouts(draft, confirmed)} />
            <Button
              variant="secondary"
              onClick={() => {
                editor.chooseAlternative(index);
                title.current?.focus();
                dialog.current?.scrollTo(0, 0);
              }}
            >
              Выбрать другой черновик{number}
            </Button>
          </section>
        );
      })}
      {!valid && <p role="alert">Исправьте ошибки в тренировке, чтобы сохранить свои изменения.</p>}
      <Button onClick={() => resolve(false)}>Загрузить из аккаунта</Button>
      <Button variant="secondary" disabled={!valid} onClick={() => resolve(true)}>
        Сохранить мои изменения
      </Button>
      <Button variant="secondary" className={styles.back} onClick={() => dialog.current?.close()}>
        Вернуться к тренировке
      </Button>
    </dialog>
  );
}
