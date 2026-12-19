import { useLayoutEffect, useRef, useState, type SubmitEvent } from "react";
import { Button, TextField } from "../../shared/ui";
import { useSession } from "../auth/session-sync";
import { deleteExercise, saveExercise, type Exercise } from "./api";
import type { Selection } from "./exercise-list";
import type { ExerciseFilter } from "./filter-exercises";
import { muscleGroupLabels, muscleGroups } from "./muscle-groups";
import styles from "./exercise-dialog.module.css";

type Props = {
  item?: Exercise;
  query: string;
  filter: ExerciseFilter;
  csrfToken: string;
  selection?: Selection;
  onConfirm: (item: Exercise) => void;
  onMissing: (id: string) => void;
  onClose: () => void;
};

type Status = "idle" | "saving" | "unavailable" | "invalid" | "forbidden" | "missing" | "duplicate";

function useDialog() {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    dialog.current?.showModal();
  }, []);
  return dialog;
}

export function ExerciseDialog({
  item,
  query,
  filter,
  csrfToken,
  selection,
  onConfirm,
  onMissing,
  onClose,
}: Props) {
  const dialog = useDialog();
  const { checkSession, endSession } = useSession();
  const initial = item ?? filter;
  const [name, setName] = useState(item?.name ?? query);
  const [type, setType] = useState<Exercise["type"]>(
    initial.type === "cardio" ? "cardio" : "strength",
  );
  const [group, setGroup] = useState(initial.type === "strength" ? initial.muscleGroup : undefined);
  const [status, setStatus] = useState<Status>("idle");
  const [existing, setExisting] = useState<Exercise>();
  const pending = status === "saving";
  const locked = pending || status === "missing";
  const normalized = name.trim().replace(/\s+/gu, " ");
  const error =
    Array.from(normalized).length > 100
      ? "В названии может быть до 100 символов."
      : /\p{Cc}/u.test(name)
        ? "Удалите управляющие символы."
        : status === "duplicate"
          ? "Упражнение с таким названием уже есть. Выберите другое название."
          : undefined;

  function confirm(item: Exercise) {
    dialog.current?.close();
    onConfirm(item);
  }

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked || existing || error || !normalized) return;
    const draft =
      type === "cardio"
        ? { name: normalized, type }
        : group
          ? { name: normalized, type, muscleGroup: group }
          : null;
    if (!draft) return;
    setStatus("saving");
    const result = await saveExercise(draft, csrfToken, item?.id);
    if (result === "unauthorized") return endSession();
    if (result === "forbidden") checkSession();
    if (result === "missing" && item) onMissing(item.id);
    if (typeof result === "string") {
      setStatus(result);
    } else if (result.status === "exists") {
      setStatus("idle");
      setExisting(result.exercise);
    } else {
      confirm(result.exercise);
    }
  }

  return (
    <dialog
      className={styles.dialog}
      ref={dialog}
      aria-labelledby="exercise-title"
      onClose={onClose}
      onCancel={(event) => {
        if (pending) event.preventDefault();
      }}
    >
      <form onSubmit={submit} aria-busy={pending}>
        <h2 id="exercise-title">{item ? "Изменить упражнение" : "Личное упражнение"}</h2>
        <TextField
          label="Название"
          placeholder="Например, жим Арнольда"
          value={name}
          readOnly={locked}
          required
          error={error}
          onChange={(event) => {
            setName(event.target.value);
            setExisting(undefined);
            setStatus("idle");
          }}
        />
        <fieldset disabled={locked}>
          <legend>Тип упражнения</legend>
          <div className={styles.types}>
            {(["strength", "cardio"] as const).map((value) => (
              <label key={value}>
                <input
                  type="radio"
                  name="draft-type"
                  checked={type === value}
                  onChange={() => {
                    setType(value);
                    if (value === "cardio") setGroup(undefined);
                  }}
                />
                {value === "strength" ? "Силовое" : "Кардио"}
              </label>
            ))}
          </div>
        </fieldset>
        {type === "strength" && (
          <label className={styles.group}>
            Группа мышц
            <select
              required
              disabled={locked}
              value={group ?? ""}
              onChange={(event) => setGroup(muscleGroups.find((key) => key === event.target.value))}
            >
              <option value="">Выберите группу</option>
              {muscleGroups.map((key) => (
                <option value={key} key={key}>
                  {muscleGroupLabels[key]}
                </option>
              ))}
            </select>
          </label>
        )}
        {status === "invalid" && <p role="alert">Проверьте название, тип и группу мышц.</p>}
        {status === "missing" && (
          <p role="alert">Упражнения больше нет в каталоге. Изменения не сохранены.</p>
        )}
        {status === "forbidden" && (
          <p role="alert">Не удалось подтвердить запрос. Обновите страницу и попробуйте ещё раз.</p>
        )}
        {status === "unavailable" && (
          <p role="alert">
            Не удалось подтвердить сохранение. Проверьте подключение и повторите попытку.
          </p>
        )}
        {existing ? (
          <>
            <p role="status">
              В каталоге уже есть «{existing.name}» (
              {existing.type === "cardio"
                ? "кардио"
                : `силовое, ${muscleGroupLabels[existing.muscleGroup]}`}
              ).
            </p>
            <Button onClick={() => confirm(existing)}>
              {!selection
                ? "Показать в каталоге"
                : selection.selected.has(existing.id)
                  ? "Вернуться к тренировке"
                  : "Добавить в тренировку"}
            </Button>
          </>
        ) : (
          <Button
            type="submit"
            disabled={locked || Boolean(error) || !normalized || (type === "strength" && !group)}
          >
            {pending
              ? "Сохраняем…"
              : status === "unavailable"
                ? "Повторить сохранение"
                : item
                  ? "Сохранить"
                  : selection
                    ? "Создать и добавить"
                    : "Создать"}
          </Button>
        )}
        <Button variant="secondary" disabled={pending} onClick={() => dialog.current?.close()}>
          Отмена
        </Button>
      </form>
    </dialog>
  );
}

export function DeleteExerciseDialog({
  item,
  csrfToken,
  onDelete,
  onClose,
}: {
  item: Exercise;
  csrfToken: string;
  onDelete: (id: string) => void;
  onClose: () => void;
}) {
  const dialog = useDialog();
  const { checkSession, endSession } = useSession();
  const [status, setStatus] = useState<"idle" | "deleting" | "forbidden" | "unavailable">("idle");
  const pending = status === "deleting";

  async function remove() {
    if (pending) return;
    setStatus("deleting");
    const result = await deleteExercise(item.id, csrfToken);
    if (result === "unauthorized") return endSession();
    if (result === "forbidden") {
      setStatus("forbidden");
      checkSession();
    } else if (result === "deleted" || result === "missing") {
      // A retry can get 404 if the first response was lost.
      dialog.current?.close();
      onDelete(item.id);
    } else {
      setStatus("unavailable");
    }
  }

  return (
    <dialog
      className={styles.dialog}
      ref={dialog}
      aria-labelledby="delete-title"
      aria-describedby="delete-warning"
      aria-busy={pending}
      onClose={onClose}
      onCancel={(event) => {
        if (pending) event.preventDefault();
      }}
    >
      <h2 id="delete-title">Удалить упражнение?</h2>
      <p id="delete-warning">
        «{item.name}» исчезнет из каталога и текущей тренировки. Отменить удаление нельзя.
      </p>
      {status === "forbidden" && (
        <p role="alert">Не удалось подтвердить запрос. Обновите страницу и попробуйте ещё раз.</p>
      )}
      {status === "unavailable" && (
        <p role="alert">
          Не удалось подтвердить удаление. Проверьте подключение и повторите попытку.
        </p>
      )}
      <Button variant="secondary" disabled={pending} onClick={() => dialog.current?.close()}>
        Отмена
      </Button>
      <Button className={styles.confirmDeletion} disabled={pending} onClick={remove}>
        {pending ? "Удаляем…" : "Удалить"}
      </Button>
    </dialog>
  );
}
