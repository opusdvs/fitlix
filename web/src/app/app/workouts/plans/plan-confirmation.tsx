import { useState } from "react";
import { formatWorkoutDate, planErrors } from "../../../../features/workouts/details";
import type { Plan } from "../../../../features/workouts/plans";
import { WorkoutDialog } from "../../../../features/workouts/workout-dialog";
import { Button, TextField } from "../../../../shared/ui";
import { dayMonth, localDateKey } from "../../dates";
import styles from "./plan.module.css";

type Props = {
  plan: Pick<Plan, "name" | "notes" | "date">;
  action: "delete" | "move";
  today: Date;
  dirty: boolean;
  valid: boolean;
  busy: boolean;
  error: string;
  retry: boolean;
  stale?: boolean;
  close: () => void;
  confirm: (target?: string) => void;
};

export function PlanConfirmation({
  plan,
  action,
  today,
  dirty,
  valid,
  busy,
  error,
  retry,
  stale = false,
  close,
  confirm,
}: Props) {
  const when = dayMonth.format(new Date(plan.date + "T00:00:00"));
  const name = plan.name.trim() || "Без названия";
  const deleting = action === "delete";
  const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
  const [target, setTarget] = useState(() =>
    plan.date < localDateKey(today) ? localDateKey(tomorrow) : "",
  );
  const label = formatWorkoutDate(target);
  const dateError =
    target === plan.date
      ? "Выберите другую дату."
      : planErrors({ ...plan, date: target }, localDateKey(today), "move").date;
  const moveLabel = label
    ? "Перенести на " + dayMonth.format(new Date(target + "T00:00:00"))
    : "Перенести";
  return (
    <WorkoutDialog
      wide
      title={deleting ? "Удалить план?" : "Перенести тренировку?"}
      descriptionId="plan-confirm"
      locked={busy}
      close={close}
      closeLabel={stale ? "Закрыть" : deleting ? "Оставить план" : "Оставить " + when}
    >
      {deleting ? (
        <p id="plan-confirm">
          План «{name}» на {when} и все его цели будут удалены. История занятий сохранится.
        </p>
      ) : (
        <>
          <p id="plan-confirm">
            «{name}» исчезнет из плана на {when}. Упражнения и цели сохранятся.
            {dirty && " Вместе с переносом сохранятся все ваши изменения."}
          </p>
          <TextField
            type="date"
            aria-label="Новая дата"
            dateLabel={label && label + " года"}
            min={localDateKey(tomorrow)}
            value={target}
            disabled={busy || stale}
            onChange={(event) => setTarget(event.target.value)}
            error={target ? dateError : undefined}
          />
          {!valid && <p role="alert">Перед переносом исправьте ошибки в плане.</p>}
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <Button
        className={deleting ? styles.confirm : undefined}
        disabled={busy || stale || (!deleting && (!valid || !!dateError))}
        aria-busy={busy}
        onClick={(event) => {
          if (event.detail <= 1) confirm(deleting ? undefined : target);
        }}
      >
        {busy
          ? deleting
            ? "Удаляем…"
            : "Переносим…"
          : retry
            ? "Повторить"
            : deleting
              ? "Удалить план"
              : moveLabel}
      </Button>
    </WorkoutDialog>
  );
}
