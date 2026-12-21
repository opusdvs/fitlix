"use client";

import { usePathname } from "next/navigation";
import { useId, useState, type ComponentProps } from "react";
import { useSession } from "../../features/auth/session-sync";
import { useCalendar } from "../../features/calendar/calendar";
import { formatWorkoutDate, recordName } from "../../features/workouts/details";
import type { RepeatStart } from "../../features/workouts/start-from-record";
import { useWorkout } from "../../features/workouts/workout";
import { WorkoutDialog } from "../../features/workouts/workout-dialog";
import { Button, ButtonLink } from "../../shared/ui";
import { calendar, completedWorkout, workout } from "./sections";
import { useStartWorkout } from "./start-workout";

type Props = Pick<ComponentProps<typeof Button>, "className" | "variant"> & {
  source: RepeatStart;
  onRefresh?: () => void;
};

export function RepeatWorkoutButton({ source, onRefresh, ...props }: Props) {
  const [open, setOpen] = useState(false);
  const title = `«${recordName(source)}» от ${formatWorkoutDate(source.date)}`;
  return (
    <>
      <Button
        {...props}
        aria-description={title}
        aria-haspopup="dialog"
        onClick={(event) => {
          event.currentTarget.focus({ preventScroll: true });
          setOpen(true);
        }}
      >
        Повторить тренировку
      </Button>
      {open && (
        <RepeatDialog
          title={title}
          source={source}
          onRefresh={onRefresh}
          close={() => setOpen(false)}
        />
      )}
    </>
  );
}

function RepeatDialog({
  title,
  source,
  onRefresh,
  close,
}: {
  title: string;
  source: RepeatStart;
  onRefresh?: () => void;
  close: () => void;
}) {
  const descriptionId = useId();
  const { reload } = useSession();
  const pathname = usePathname();
  const month = useCalendar();
  const { clearStartError } = useWorkout();
  const { onStart, status, startTarget } = useStartWorkout();
  const [started, setStarted] = useState(false);
  const busy = status === "starting" || started;
  const error =
    typeof startTarget === "object" &&
    startTarget.status === "completed" &&
    startTarget.id === source.id
      ? status
      : "idle";
  const stale = error === "missing" || error === "workout_changed";

  function dismiss() {
    if (stale) month?.refresh();
    if (error !== "idle") clearStartError();
    close();
    if (stale || error === "workout_active" || error === "workout_exercise_changed") onRefresh?.();
  }

  return (
    <WorkoutDialog
      title="Повторить тренировку?"
      descriptionId={descriptionId}
      locked={busy}
      close={dismiss}
      closeLabel={error === "idle" || busy ? "Отмена" : "Закрыть"}
    >
      <div id={descriptionId}>
        <strong>{title}</strong>
        <p>
          Скопируются упражнения и структура подходов, включая пропущенные. Результаты и заметки
          останутся пустыми.
        </p>
      </div>
      {error === "workout_active" ? (
        <>
          <p role="alert">Уже идёт другая тренировка.</p>
          <ButtonLink href={workout.href} prefetch={false}>
            Продолжить тренировку
          </ButtonLink>
        </>
      ) : error === "missing" ? (
        <>
          <p role="alert">Тренировка больше недоступна.</p>
          <ButtonLink href={calendar.href} prefetch={false} onClick={dismiss}>
            Открыть календарь
          </ButtonLink>
        </>
      ) : error === "workout_changed" ? (
        <>
          <p role="alert">Запись изменилась. Проверьте её перед повтором.</p>
          {pathname === calendar.href ? (
            <ButtonLink href={completedWorkout.href.replace("[id]", source.id)} prefetch={false}>
              Загрузить актуальную версию
            </ButtonLink>
          ) : onRefresh ? (
            <Button onClick={dismiss}>Обновить дневник</Button>
          ) : (
            <Button onClick={reload}>Загрузить актуальную версию</Button>
          )}
        </>
      ) : error === "workout_exercise_changed" ? (
        <p role="alert">
          Тип упражнения изменился. Повторить тренировку с прежней структурой подходов не получится.
        </p>
      ) : (
        <>
          {error === "unavailable" && (
            <p role="alert">
              Не удалось начать тренировку. Проверьте соединение и повторите попытку.
            </p>
          )}
          {error === "forbidden" && (
            <p role="alert">
              Не удалось подтвердить запрос. Обновите страницу и попробуйте ещё раз.
            </p>
          )}
          {error === "invalid" && <p role="alert">Проверьте дату и часовой пояс устройства.</p>}
          <Button
            disabled={busy}
            aria-busy={busy}
            onClick={async (event) => {
              if (event.detail <= 1 && (await onStart(source)) === "started") setStarted(true);
            }}
          >
            {busy ? "Начинаем…" : error === "unavailable" ? "Повторить" : "Начать сегодня"}
          </Button>
        </>
      )}
    </WorkoutDialog>
  );
}
