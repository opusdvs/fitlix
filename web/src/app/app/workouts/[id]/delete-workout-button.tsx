"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { useSession } from "../../../../features/auth/session-sync";
import { useCalendar, useShowCalendarDate } from "../../../../features/calendar/calendar";
import type { WorkoutSummary } from "../../../../features/workouts/summary";
import { deleteSummary } from "../../../../features/workouts/summary-edit";
import { WorkoutDialog } from "../../../../features/workouts/workout-dialog";
import { Button, ButtonLink } from "../../../../shared/ui";
import { dayMonth } from "../../dates";
import { calendar } from "../../sections";
import styles from "./results.module.css";

type Props = Pick<WorkoutSummary, "id" | "version" | "name" | "date"> & { csrfToken: string };
type Status = "closed" | "confirm" | "deleting" | Awaited<ReturnType<typeof deleteSummary>>;

export function DeleteWorkoutButton({ id, version, name, date, csrfToken }: Props) {
  const router = useRouter();
  const month = useCalendar();
  const showDate = useShowCalendarDate();
  const { sessionSignal, endSession, checkSession, reload } = useSession();
  const trigger = useRef<HTMLButtonElement>(null);
  const [status, setStatus] = useState<Status>("closed");
  const busy = status === "deleting" || status === "deleted";
  const stale = status === "conflict" || status === "missing" || status === "invalid";
  const retry = status === "unavailable" || status === "forbidden";
  const day = new Date(date + "T00:00:00");

  async function remove() {
    if (busy || stale) return;
    setStatus("deleting");
    const result = await deleteSummary(id, version, csrfToken, sessionSignal);
    if (sessionSignal.aborted) return;
    if (result === "unauthorized") return endSession();
    if (result === "forbidden") checkSession();
    if (!trigger.current) {
      month?.refresh();
      return;
    }
    setStatus(result);
    if (result === "deleted") {
      showDate?.(day);
      router.replace(calendar.href);
    } else if (result === "missing" || result === "conflict") {
      month?.refresh();
    }
  }

  return (
    <>
      <Button
        ref={trigger}
        className={styles.remove}
        aria-haspopup="dialog"
        onClick={() => setStatus("confirm")}
      >
        Удалить
      </Button>
      {status !== "closed" && (
        <WorkoutDialog
          title="Удалить тренировку?"
          descriptionId="delete-record"
          locked={busy}
          close={() => setStatus("closed")}
          closeLabel={stale ? "Закрыть" : "Оставить запись"}
        >
          {status === "missing" ? (
            <>
              <p id="delete-record" role="alert">
                Тренировка больше недоступна.
              </p>
              <ButtonLink replace href={calendar.href}>
                Открыть календарь
              </ButtonLink>
            </>
          ) : stale ? (
            <>
              <p id="delete-record" role="alert">
                {status === "conflict"
                  ? "Запись изменили в другой вкладке или на другом устройстве. Проверьте её перед удалением."
                  : "Не удалось удалить тренировку. Обновите запись."}
              </p>
              <Button onClick={reload}>Загрузить актуальную версию</Button>
            </>
          ) : (
            <>
              <p id="delete-record">
                Запись «{name.trim() || "Без названия"}» за {dayMonth.format(day)} исчезнет из
                календаря и истории упражнений.
              </p>
              {retry && (
                <p role="alert">
                  Не удалось подтвердить удаление. Проверьте соединение и повторите попытку.
                </p>
              )}
              <Button
                className={styles.confirm}
                disabled={busy}
                aria-busy={busy}
                onClick={(event) => {
                  if (event.detail <= 1) void remove();
                }}
              >
                {busy ? "Удаляем…" : retry ? "Повторить" : "Удалить тренировку"}
              </Button>
            </>
          )}
        </WorkoutDialog>
      )}
    </>
  );
}
