"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { Button } from "../../shared/ui";
import type { ActiveWorkout } from "./api";
import type { completionSummary } from "./completion";
import { formatWorkoutDate } from "./details";
import { useWorkout } from "./workout";
import { WorkoutClock } from "./workout-clock";
import { WorkoutDialog } from "./workout-dialog";
import dialogStyles from "./workout-dialog.module.css";
import styles from "./workout-completion.module.css";

type Props = {
  workout: ActiveWorkout;
  results: ReturnType<typeof completionSummary>;
  partial: boolean;
  summaryHref: string;
};

export function FinishWorkoutButton({ valid, ...props }: Props & { valid: boolean }) {
  const { editor } = useWorkout();
  const [open, setOpen] = useState(false);
  const blocked =
    editor.recovery !== "ready" ||
    (editor.dirty &&
      editor.status !== "changed" &&
      editor.status !== "saving" &&
      editor.status !== "checking");
  const disabled = blocked || !valid;
  if (open && disabled) setOpen(false);

  return (
    <>
      <Button
        className={props.partial ? dialogStyles.secondary : styles.finish}
        variant={props.partial ? "secondary" : "primary"}
        aria-haspopup="dialog"
        disabled={disabled}
        onClick={() => {
          editor.flush();
          setOpen(true);
        }}
      >
        Завершить тренировку
      </Button>
      {open && <CompletionDialog {...props} close={() => setOpen(false)} />}
    </>
  );
}

function CompletionDialog({
  workout,
  results,
  partial,
  summaryHref,
  close,
}: Props & { close: () => void }) {
  const { editor, showCompletion } = useWorkout();
  const [requested, setRequested] = useState(false);
  const [error, setError] = useState("");
  const sending = requested && !editor.dirty;

  const send = useEffectEvent(() => editor.complete(workout));
  const onResult = useEffectEvent((result: Awaited<ReturnType<typeof editor.complete>>) => {
    if (typeof result !== "string") {
      showCompletion(summaryHref);
      return;
    }
    setRequested(false);
    if (result === "other-draft")
      setError(
        "Сохраните правки в другой вкладке. Если она уже закрыта, обновите страницу для восстановления черновика.",
      );
    if (result === "invalid") setError("Проверьте отметки и показатели тренировки.");
    if (result === "forbidden") setError("Не удалось подтвердить запрос. Повторите попытку.");
    if (result === "unavailable")
      setError("Не удалось подтвердить завершение. Проверьте подключение и повторите попытку.");
  });

  // One confirmation may have to wait for both sections of the autosave queue.
  useEffect(() => {
    if (sending) void send().then(onResult);
  }, [sending]);

  return (
    <WorkoutDialog
      title="Завершить тренировку?"
      descriptionId={partial ? "completion-date completion-warning" : "completion-date"}
      close={close}
      locked={sending}
      onContinue={() => setRequested(false)}
    >
      <p id="completion-date">
        Результаты за <time dateTime={workout.date}>{formatWorkoutDate(workout.date)}</time>{" "}
        сохранятся в дневнике.
      </p>
      <WorkoutClock startedAt={workout.startedAt} date={workout.date} preview />
      <ul className={styles.results} aria-label="Выполненные упражнения">
        {results.map(({ id, name, result }) => (
          <li key={id}>
            {name} — <span>{result}</span>
          </li>
        ))}
      </ul>
      {partial && (
        <p id="completion-warning">Неотмеченные подходы и кардио не войдут в результаты.</p>
      )}
      {error && <p role="alert">{error}</p>}
      <Button
        disabled={requested}
        aria-busy={requested}
        onClick={() => {
          setError("");
          setRequested(true);
        }}
      >
        {sending
          ? "Завершаем…"
          : requested
            ? "Сохраняем изменения…"
            : error
              ? "Повторить"
              : "Завершить тренировку"}
      </Button>
    </WorkoutDialog>
  );
}
