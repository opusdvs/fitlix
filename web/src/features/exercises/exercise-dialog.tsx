import { useEffect, useLayoutEffect, useRef, useState, type SubmitEvent } from "react";
import { Button, ButtonLink, TextField } from "../../shared/ui";
import { useSession } from "../auth/session-sync";
import { archiveExercise, saveExercise, type Exercise } from "./api";
import type { ExerciseFilter } from "./filter-exercises";
import { historyHref, loadWorkoutCount, workoutCountLabel } from "./history";
import { muscleGroupLabels, muscleGroups } from "./muscle-groups";
import styles from "./exercise-dialog.module.css";

type Props = {
  item?: Exercise;
  query: string;
  filter: ExerciseFilter;
  csrfToken: string;
  counts?: ReadonlyMap<string, number>;
  selecting?: boolean;
  plan?: boolean;
  onConfirm: (item: Exercise) => void;
  onRemoveFromCatalog: (id: string) => void;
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

function DiaryHistory({ id, locked }: { id: string; locked: boolean }) {
  const { endSession, sessionSignal } = useSession();
  const [label, setLabel] = useState("…");
  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, sessionSignal]);
    void loadWorkoutCount(id, signal).then((count) => {
      if (signal.aborted) return;
      if (count === "unauthorized") return endSession();
      setLabel(count === "unavailable" ? "—" : workoutCountLabel(count));
    });
    return () => controller.abort();
  }, [id, endSession, sessionSignal]);

  return (
    <div className={styles.history}>
      <p>
        В дневнике <span aria-live="polite">{label}</span>
      </p>
      <ButtonLink variant="secondary" prefetch={false} href={historyHref(id)} inert={locked}>
        История упражнения
      </ButtonLink>
    </div>
  );
}

export function ExerciseDialog({
  item,
  query,
  filter,
  csrfToken,
  counts,
  selecting,
  plan,
  onConfirm,
  onRemoveFromCatalog,
  onClose,
}: Props) {
  const dialog = useDialog();
  const { checkSession, endSession } = useSession();
  const [confirmingArchive, setConfirmingArchive] = useState(false);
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
    if (result === "missing" && item) onRemoveFromCatalog(item.id);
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
    <>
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
          {item?.type === "strength" && type === "cardio" && (
            <p role="alert">
              При сохранении будут удалены все подходы этого упражнения в текущей тренировке.
              Отменить удаление нельзя.
            </p>
          )}
          {item?.type === "cardio" && type === "strength" && (
            <p role="alert">
              При сохранении будут удалены время, дистанция и отметки выполнения этого упражнения в
              текущей тренировке. Отменить удаление нельзя.
            </p>
          )}
          {type === "strength" && (
            <label className={styles.group}>
              Группа мышц
              <select
                required
                disabled={locked}
                value={group ?? ""}
                onChange={(event) =>
                  setGroup(muscleGroups.find((key) => key === event.target.value))
                }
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
          {item && <DiaryHistory key={item.id} id={item.id} locked={locked} />}
          {status === "invalid" && <p role="alert">Проверьте название, тип и группу мышц.</p>}
          {status === "missing" && (
            <p role="alert">Упражнения больше нет в каталоге. Изменения не сохранены.</p>
          )}
          {status === "forbidden" && (
            <p role="alert">
              Не удалось подтвердить запрос. Обновите страницу и попробуйте ещё раз.
            </p>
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
                {!counts
                  ? "Показать в каталоге"
                  : selecting
                    ? "Выбрать упражнение"
                    : counts.has(existing.id)
                      ? "Добавить ещё раз"
                      : plan
                        ? "Добавить в план"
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
                    : counts
                      ? selecting
                        ? "Создать и выбрать"
                        : "Создать и добавить"
                      : "Создать"}
            </Button>
          )}
          {item && (
            <Button
              className={styles.archiveAction}
              disabled={locked}
              aria-haspopup="dialog"
              onClick={() => setConfirmingArchive(true)}
            >
              Архивировать
            </Button>
          )}
          <Button variant="secondary" disabled={pending} onClick={() => dialog.current?.close()}>
            Отмена
          </Button>
        </form>
      </dialog>
      {item && confirmingArchive && (
        <ArchiveExerciseDialog
          item={item}
          csrfToken={csrfToken}
          onArchive={() => {
            dialog.current?.close();
            onRemoveFromCatalog(item.id);
          }}
          onClose={() => setConfirmingArchive(false)}
        />
      )}
    </>
  );
}

function ArchiveExerciseDialog({
  item,
  csrfToken,
  onArchive,
  onClose,
}: {
  item: Exercise;
  csrfToken: string;
  onArchive: () => void;
  onClose: () => void;
}) {
  const dialog = useDialog();
  const cancel = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    cancel.current?.focus();
  }, []);
  const { checkSession, endSession } = useSession();
  const [status, setStatus] = useState<"idle" | "archiving" | "forbidden" | "unavailable">("idle");
  const pending = status === "archiving";

  async function archive() {
    if (pending) return;
    setStatus("archiving");
    const result = await archiveExercise(item.id, csrfToken);
    if (result === "unauthorized") return endSession();
    if (result === "forbidden") {
      setStatus("forbidden");
      checkSession();
    } else if (result === "archived") {
      dialog.current?.close();
      onArchive();
    } else {
      setStatus("unavailable");
    }
  }

  return (
    <dialog
      className={`${styles.dialog} ${styles.archiveDialog}`}
      ref={dialog}
      aria-labelledby="archive-title"
      aria-describedby="archive-warning"
      aria-busy={pending}
      onClose={onClose}
      onCancel={(event) => {
        if (pending) event.preventDefault();
      }}
    >
      <h2 id="archive-title">Архивировать упражнение?</h2>
      <p id="archive-warning">
        «{item.name}» исчезнет из каталога. Выполненные подходы останутся в истории тренировок.
      </p>
      {status === "forbidden" && (
        <p role="alert">Не удалось подтвердить запрос. Обновите страницу и попробуйте ещё раз.</p>
      )}
      {status === "unavailable" && (
        <p role="alert">
          Не удалось подтвердить архивирование. Проверьте подключение и повторите попытку.
        </p>
      )}
      <Button className={styles.confirmArchive} disabled={pending} onClick={archive}>
        {pending ? "Архивируем…" : "Архивировать"}
      </Button>
      <Button
        ref={cancel}
        variant="secondary"
        className={styles.keep}
        disabled={pending}
        onClick={() => dialog.current?.close()}
      >
        Оставить в каталоге
      </Button>
    </dialog>
  );
}
