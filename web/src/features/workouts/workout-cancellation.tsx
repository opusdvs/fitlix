"use client";

import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useState } from "react";
import { Button } from "../../shared/ui";
import { useShowCalendarDate } from "../calendar/calendar";
import type { ActiveWorkout } from "./api";
import { cancellationWarning } from "./details";
import { useWorkout } from "./workout";
import { WorkoutDialog } from "./workout-dialog";
import styles from "./workout-cancellation.module.css";

type Props = { workout: ActiveWorkout; returnHref: string };

export function CancelWorkoutButton(props: Props) {
  const { editor } = useWorkout();
  const [open, setOpen] = useState(false);
  const disabled =
    editor.recovery !== "ready" || editor.status === "conflict" || editor.status === "missing";
  if (open && disabled) setOpen(false);

  return (
    <>
      <Button
        className={styles.cancel}
        data-planned={!!props.workout.sourcePlan}
        disabled={disabled}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        Отменить тренировку
      </Button>
      {open && <CancellationDialog {...props} close={() => setOpen(false)} />}
    </>
  );
}

function CancellationDialog({ workout, returnHref, close }: Props & { close: () => void }) {
  const router = useRouter();
  const showDate = useShowCalendarDate();
  const { editor } = useWorkout();
  const { setCancellingId } = editor;
  const [warned, setWarned] = useState(editor.hasOtherDraft);
  const [requested, setRequested] = useState(false);
  const [error, setError] = useState("");
  const sending = requested && editor.status !== "saving" && editor.status !== "checking";

  // Resume queued changes if the athlete returns to editing, including after a failure.
  useEffect(() => () => setCancellingId(null), [setCancellingId]);

  const send = useEffectEvent(() => editor.cancel(warned));
  const onResult = useEffectEvent((result: Awaited<ReturnType<typeof editor.cancel>>) => {
    if (typeof result !== "string") {
      if (workout.sourcePlan) showDate?.(new Date(workout.sourcePlan.date + "T00:00:00"));
      router.replace(returnHref);
      return;
    }
    setRequested(false);
    if (result === "other-draft") setWarned(true);
    if (result === "invalid" || result === "forbidden")
      setError("Не удалось подтвердить запрос. Повторите попытку.");
    if (result === "unavailable")
      setError("Не удалось подтвердить отмену. Проверьте подключение и повторите попытку.");
  });

  useEffect(() => {
    if (sending) void send().then(onResult);
  }, [sending]);

  return (
    <WorkoutDialog
      title="Отменить тренировку?"
      descriptionId={warned ? "cancel-warning cancel-other" : "cancel-warning"}
      locked={requested}
      close={close}
    >
      <p id="cancel-warning">{cancellationWarning(workout.sourcePlan)}</p>
      {warned && (
        <p id="cancel-other" role="status">
          В другой вкладке есть несохранённые изменения. Они тоже будут удалены.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      <Button
        className={styles.confirm}
        disabled={requested}
        aria-busy={requested}
        onClick={(event) => {
          // A double-click on the trigger can land its second click on this button.
          if (event.detail > 1) return;
          setError("");
          setCancellingId(workout.id);
          setRequested(true);
        }}
      >
        {requested ? "Отменяем…" : error ? "Повторить" : "Отменить тренировку"}
      </Button>
    </WorkoutDialog>
  );
}
