"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";
import { Button, PlusIcon, TextArea } from "../../shared/ui";
import type { EditableBlock } from "./api";
import { useWorkout } from "./workout";
import dialogStyles from "./workout-dialog.module.css";
import styles from "./exercise-note.module.css";

type Exercise = EditableBlock["exercise"];

export function ExerciseNote({ exercise, locked }: { exercise: Exercise; locked: boolean }) {
  const [open, setOpen] = useState(false);
  const { name, note } = exercise;
  const action = note ? "Изменить заметку" : "Добавить заметку";
  return (
    <div className={styles.note} data-filled={!!note}>
      {note && (
        <div className={styles.content}>
          <div className={styles.meta}>Моя заметка</div>
          <div dir="auto">{note}</div>
        </div>
      )}
      <Button
        className={styles.trigger}
        variant="secondary"
        aria-haspopup="dialog"
        aria-label={`${action} к упражнению «${name}»`}
        disabled={locked}
        onClick={() => setOpen(true)}
      >
        {!note && <PlusIcon />}
        {note ? "Изменить" : action}
      </Button>
      {open && <NoteDialog exercise={exercise} close={() => setOpen(false)} />}
    </div>
  );
}

function NoteDialog({ exercise, close }: { exercise: Exercise; close: () => void }) {
  const { saveNote } = useWorkout();
  const [text, setText] = useState(exercise.note ?? "");
  const [deleting, setDeleting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const help = useId();
  const tooLong = [...text].length > 2000;
  const invalid = tooLong || !text.trim() || text.includes("\0");

  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    element.querySelector<HTMLElement>(deleting ? "h2" : "textarea")?.focus();
  }, [deleting]);

  function confirmDeletion(value: boolean) {
    setFailed(false);
    setDeleting(value);
  }

  function cancel() {
    if (saving) return;
    if (deleting) confirmDeletion(false);
    else dialog.current?.close();
  }

  async function submit() {
    if (saving || (!deleting && invalid)) return;
    setSaving(true);
    setFailed(false);
    if (await saveNote(exercise.id, deleting ? null : text)) dialog.current?.close();
    else {
      setFailed(true);
      setSaving(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      className={dialogStyles.dialog}
      data-wide
      aria-labelledby={title}
      aria-describedby={help}
      onClose={close}
      onCancel={(event) => {
        event.preventDefault();
        cancel();
      }}
    >
      <div>
        <div className={styles.meta}>{exercise.name}</div>
        <h2 id={title} tabIndex={-1}>
          {deleting ? "Удалить заметку?" : exercise.note ? "Изменить заметку" : "Новая заметка"}
        </h2>
      </div>
      {!deleting && (
        <TextArea
          label=""
          aria-label="Текст заметки"
          aria-describedby={help}
          className={styles.field}
          placeholder="Например, высота сиденья"
          value={text}
          readOnly={saving}
          onChange={(event) => {
            setText(event.target.value);
            setFailed(false);
          }}
          error={
            tooLong
              ? "Не больше 2 000 символов"
              : text.includes("\0")
                ? "Удалите нулевой символ"
                : undefined
          }
        />
      )}
      <p className={styles.help} id={help}>
        {deleting
          ? "Подсказка к упражнению исчезнет. Подходы и заметки к тренировке сохранятся."
          : "Заметку видите только вы. Она появится и на следующих тренировках."}
      </p>
      {failed && (
        <p role="alert">
          {deleting ? "Не удалось удалить заметку." : "Не удалось сохранить заметку."} Попробуйте
          ещё раз.
        </p>
      )}
      <div className={styles.actions}>
        <Button
          className={dialogStyles.secondary}
          variant="secondary"
          disabled={saving}
          onClick={cancel}
        >
          Отмена
        </Button>
        <Button
          className={deleting ? styles.danger : undefined}
          disabled={saving || (!deleting && invalid)}
          onClick={submit}
        >
          {deleting ? "Удалить" : "Сохранить"}
        </Button>
      </div>
      {exercise.note && !deleting && (
        <Button
          className={styles.remove}
          variant="secondary"
          disabled={saving}
          onClick={() => confirmDeletion(true)}
        >
          Удалить заметку
        </Button>
      )}
    </dialog>
  );
}
