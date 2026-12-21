"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { useSession } from "../../../../../features/auth/session-sync";
import { useCalendar } from "../../../../../features/calendar/calendar";
import { fieldErrors, formatWorkoutDate } from "../../../../../features/workouts/details";
import { exerciseLabels, type WorkoutSummary } from "../../../../../features/workouts/summary";
import {
  editableResults,
  saveSummary,
  validResults,
} from "../../../../../features/workouts/summary-edit";
import { Button, ButtonLink, TextArea, TextField } from "../../../../../shared/ui";
import { localDateKey } from "../../../dates";
import { calendar, completedWorkout, editCompleted } from "../../../sections";
import { useActionsHeight } from "../../use-actions-height";
import { CompletedHeader } from "../completed-header";
import { ExerciseFields } from "./exercise-fields";
import styles from "./edit.module.css";

type Status = "idle" | "saving" | Awaited<ReturnType<typeof saveSummary>>;
type Props = { summary: WorkoutSummary; csrfToken: string };

export function SummaryEditor({ summary, csrfToken }: Props) {
  const router = useRouter();
  const month = useCalendar();
  const { sessionSignal, endSession, checkSession, reload } = useSession();
  const form = useRef<HTMLFormElement>(null);
  const actions = useActionsHeight(form, true);
  const [details, setDetails] = useState({
    name: summary.name,
    date: summary.date,
    notes: summary.notes,
  });
  const [results, setResults] = useState(() => editableResults(summary.exercises));
  const [status, setStatus] = useState<Status>("idle");
  const today = month ? localDateKey(month.today) : undefined;
  const errors = fieldErrors(details, today);
  const moved = !errors.date && details.date !== summary.date;
  const ready = month && !Object.keys(errors).length && validResults(results);
  const busy = status === "saving" || status === "saved";
  const locked = busy || status === "conflict" || status === "missing";
  const retry = status === "unavailable" || status === "forbidden";
  const record = completedWorkout.href.replace("[id]", summary.id);
  const labels = exerciseLabels(summary.exercises);

  function edit(field: keyof typeof details, value: string) {
    setDetails({ ...details, [field]: value });
    setStatus("idle");
  }

  async function submit() {
    if (locked || !ready) return;
    setStatus("saving");
    const result = await saveSummary(
      summary.id,
      {
        ...details,
        version: summary.version,
        utcOffsetMinutes: -new Date().getTimezoneOffset(),
        exercises: results,
      },
      csrfToken,
      sessionSignal,
    );
    if (sessionSignal.aborted) return;
    if (result === "unauthorized") return endSession();
    if (result === "forbidden") checkSession();
    if (!form.current) {
      month.refresh();
      return;
    }
    setStatus(result);
    if (result === "conflict" || result === "missing") month.refresh();
    if (result === "saved") {
      month.select(new Date(details.date + "T00:00:00"));
      month.refresh();
      router.replace(record);
    }
  }

  return (
    <>
      <CompletedHeader
        name={editCompleted.title}
        date={status === "saved" ? details.date : summary.date}
      />
      <form
        className={styles.form}
        ref={form}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <fieldset className={styles.details} disabled={locked}>
          <TextField
            label="Название"
            value={details.name}
            error={errors.name}
            onChange={(event) => edit("name", event.target.value)}
          />
          <TextField
            label="Дата тренировки"
            type="date"
            dateLabel={formatWorkoutDate(details.date)}
            required
            min="0001-01-01"
            max={today}
            value={details.date}
            error={errors.date}
            aria-describedby={moved ? "date-change" : undefined}
            onChange={(event) => edit("date", event.target.value)}
          />
          {moved && (
            <p id="date-change" role="status" className={styles.hint}>
              После сохранения тренировка переместится в календаре с{" "}
              {formatWorkoutDate(summary.date)} на {formatWorkoutDate(details.date)}.
            </p>
          )}
          <TextArea
            label="Заметки"
            rows={1}
            value={details.notes}
            error={errors.notes}
            onChange={(event) => edit("notes", event.target.value)}
          />
        </fieldset>
        <section className={styles.exercises} aria-label="Результаты упражнений">
          {results.map((item, index) => {
            const exercise = summary.exercises[index];
            return (
              <ExerciseFields
                key={item.position}
                label={labels[index]}
                result={item}
                locked={locked}
                bodyweight={"isBodyweight" in exercise && exercise.isBodyweight}
                change={(value) => {
                  setResults(
                    results.map((other) => (other.position === value.position ? value : other)),
                  );
                  setStatus("idle");
                }}
              />
            );
          })}
        </section>
        <div ref={actions} className={styles.actions}>
          {status === "missing" ? (
            <>
              <p role="alert">Тренировка больше недоступна.</p>
              <ButtonLink replace href={calendar.href}>
                Открыть календарь
              </ButtonLink>
            </>
          ) : status === "conflict" ? (
            <>
              <p role="alert">
                Запись изменили в другой вкладке или на другом устройстве. При загрузке актуальной
                версии ваши правки будут потеряны.
              </p>
              <Button onClick={reload}>Загрузить актуальную версию</Button>
            </>
          ) : (
            <>
              {retry && (
                <p role="alert">
                  Не удалось подтвердить сохранение. Проверьте соединение и повторите попытку.
                </p>
              )}
              {status === "invalid" && <p role="alert">Проверьте дату и результаты упражнений.</p>}
              <Button type="submit" disabled={!ready || busy}>
                {busy ? "Сохраняем…" : retry ? "Повторить" : "Сохранить изменения"}
              </Button>
            </>
          )}
          {status !== "missing" &&
            (busy ? (
              <Button className={styles.cancel} variant="secondary" disabled>
                Отменить правки
              </Button>
            ) : (
              <ButtonLink
                className={styles.cancel}
                variant="secondary"
                prefetch={false}
                href={record}
                replace
              >
                Отменить правки
              </ButtonLink>
            ))}
        </div>
      </form>
    </>
  );
}
