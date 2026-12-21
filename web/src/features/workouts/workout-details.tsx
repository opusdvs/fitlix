"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";
import { Badge, Button, PencilIcon, TextArea, TextField } from "../../shared/ui";
import type { ActiveWorkout } from "./api";
import { fieldErrors, formatWorkoutDate, workoutToday } from "./details";
import { useWorkout } from "./workout";
import styles from "./workout-details.module.css";

function subscribe(update: () => void) {
  document.addEventListener("visibilitychange", update);
  document.addEventListener("focusin", update);
  return () => {
    document.removeEventListener("visibilitychange", update);
    document.removeEventListener("focusin", update);
  };
}

export function useWorkoutDetails(workout: ActiveWorkout | null) {
  const { editor } = useWorkout();
  const today = useSyncExternalStore(
    subscribe,
    () => (workout ? workoutToday(workout.startedAt, Date.now()) : undefined),
    () => undefined,
  );
  const errors = workout ? fieldErrors(workout, today) : {};
  const invalid = Object.keys(errors).length > 0 || editor.status === "invalid";
  const [open, setOpen] = useState(invalid);
  const [wasInvalid, setWasInvalid] = useState(invalid);
  if (invalid !== wasInvalid) {
    setWasInvalid(invalid);
    if (invalid) setOpen(true);
  }
  const toggle = workout?.exercises.length
    ? { expanded: open, onClick: () => setOpen(!open) }
    : null;
  return {
    today,
    errors,
    toggle,
    conflict: editor.status === "conflict" ? editor.confirmed : undefined,
  };
}

type Details = ReturnType<typeof useWorkoutDetails>;

export function WorkoutDetailsButton({ toggle }: { toggle: NonNullable<Details["toggle"]> }) {
  const label = "Название, дата и заметки";
  return (
    <Button
      variant="secondary"
      className={styles.pencil}
      aria-label={label}
      title={label}
      aria-expanded={toggle.expanded}
      aria-controls="workout-details"
      onClick={toggle.onClick}
    >
      <PencilIcon />
    </Button>
  );
}

type Props = { workout: ActiveWorkout; details: Details; children: ReactNode };

export function WorkoutDetails({ workout, details, children }: Props) {
  const { toggle, errors } = details;
  const recording = !!toggle || !!details.conflict;
  return (
    <section className={styles.card} data-recording={recording} aria-label="Сведения о тренировке">
      <SaveStatus recording={recording} />
      <div className={styles.body}>
        <WorkoutDetailsForm workout={workout} details={details}>
          {children}
        </WorkoutDetailsForm>
        {toggle &&
          !toggle.expanded &&
          Object.values(errors).map((error) => (
            <p className={styles.mobileError} role="alert" key={error}>
              {error}
            </p>
          ))}
        <SaveNotices />
      </div>
    </section>
  );
}

function WorkoutDetailsForm({ workout, details: { today, errors, toggle }, children }: Props) {
  const { editor } = useWorkout();
  return (
    <div id="workout-details" className={styles.fields} data-expanded={toggle?.expanded}>
      <TextField
        label="Название тренировки"
        placeholder="Например, грудь и кардио"
        value={workout.name}
        onChange={(event) => editor.edit(workout, "name", event.target.value)}
        onBlur={editor.flush}
        error={errors.name}
      />
      <TextField
        type="date"
        dateLabel={formatWorkoutDate(workout.date)}
        label="Дата"
        required
        min="0001-01-01"
        max={today}
        value={workout.date}
        onChange={(event) => editor.edit(workout, "date", event.target.value)}
        onBlur={editor.flush}
        error={errors.date}
      />
      <TextArea
        label="Заметки"
        placeholder="По желанию"
        rows={1}
        value={workout.notes}
        onChange={(event) => editor.edit(workout, "notes", event.target.value)}
        onBlur={editor.flush}
        error={errors.notes}
      />
      {children}
    </div>
  );
}

function SaveStatus({ recording }: { recording: boolean }) {
  const { status, alternatives } = useWorkout().editor;
  const idle = !status || status === "idle";
  if (idle && !recording) return null;
  const saved = idle || status === "saved";
  const saving = status === "saving" || status === "checking";
  let message = "Не сохранено";
  if (status === "conflict") {
    message = alternatives?.length ? "Есть разные черновики" : "Есть изменения в аккаунте";
  } else if (saved) message = "Изменения сохранены";
  else if (saving) message = "Сохраняем изменения…";
  return recording ? (
    <Badge role="status" className={styles.status} tone={saved ? "success" : "neutral"}>
      {message}
    </Badge>
  ) : (
    <p role="status" className={styles.status}>
      {message}
    </p>
  );
}

function SaveNotices() {
  const { editor } = useWorkout();
  const { status, storageError } = editor;
  return (
    <>
      {editor.draftInAnotherTab && (
        <p role="status">Несохранённые правки остались в другой вкладке.</p>
      )}
      {storageError && (
        <p role="alert">
          Не удалось сохранить черновик на устройстве. Не закрывайте страницу, пока правки не
          сохранятся в аккаунте.
        </p>
      )}
      {(status === "unavailable" || status === "forbidden") && (
        <>
          <p role="alert">
            Не удалось сохранить тренировку в аккаунте.{" "}
            {!storageError && "Правки сохранены на устройстве. "}
            Проверьте подключение и повторите попытку.
          </p>
          <Button variant="secondary" onClick={editor.retry}>
            Повторить
          </Button>
        </>
      )}
      {status === "missing" && (
        <p role="alert">
          Эта тренировка больше не активна. Скопируйте нужные сведения перед обновлением страницы.
        </p>
      )}
      {status === "invalid-list" && (
        <p role="alert">
          Проверьте список упражнений. Уберите недоступные упражнения и добавьте их заново из
          каталога.
        </p>
      )}
      {status === "invalid" && <p role="alert">Проверьте название, дату и заметки.</p>}
    </>
  );
}
