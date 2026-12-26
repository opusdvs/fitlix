"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useSession } from "../../../../../features/auth/session-sync";
import { useCalendar } from "../../../../../features/calendar/calendar";
import { formatWorkoutDate, planErrors } from "../../../../../features/workouts/details";
import type { Profile } from "../../../../../features/profile/api";
import { PlanBlocks, planBlockSummary } from "../../../../../features/workouts/plan-blocks";
import { createPlan, type PlanCopy } from "../../../../../features/workouts/plans";
import { WorkoutDialog } from "../../../../../features/workouts/workout-dialog";
import { Button, EmptyState, PencilIcon, TextField } from "../../../../../shared/ui";
import { dayMonth, localDateKey, longDate } from "../../../dates";
import { PlanHeader } from "../../../diary-shell";
import { calendar } from "../../../sections";
import { useActionsHeight } from "../../use-actions-height";
import { PlanFields } from "../plan-fields";
import { PlanPicker } from "../plan-picker";
import { usePlanExercises } from "../use-plan-exercises";
import styles from "../plan.module.css";

type Status = "idle" | "saving" | Awaited<ReturnType<typeof createPlan>>;

type Props = {
  initialDate: string;
  csrfToken: string;
  user: Profile;
  source?: PlanCopy & { id: string };
};

export function PlanForm({ initialDate, csrfToken, user, source }: Props) {
  const router = useRouter();
  const month = useCalendar();
  const { checkSession, endSession, sessionSignal } = useSession();
  const [details, setDetails] = useState({
    name: source?.name ?? "",
    date: initialDate,
    notes: "",
  });
  const [showDetails, setShowDetails] = useState(false);
  const [status, setStatus] = useState<Status>("idle");
  const requestId = useRef<string | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const { items, goals, picking, setPicking, focusedCardioId, expand, updateItems, add } =
    usePlanExercises(form, () => setStatus("idle"), source);
  const actions = useActionsHeight(form, !picking);
  const fieldsRef = useRef<HTMLFieldSetElement>(null);

  useEffect(() => {
    if (!month || requestId.current) return;
    if (initialDate < localDateKey(month.today)) {
      router.replace(calendar.href);
      return;
    }
    requestId.current = crypto.randomUUID();
    // Restore deep links once. Keep the preferred 31st when February shows its last day.
    if (!source && initialDate !== localDateKey(month.selected))
      month.select(new Date(initialDate + "T00:00:00"));
  }, [initialDate, month, router, source]);

  const today = month && localDateKey(month.today);
  const errors = planErrors(details, today ?? "");
  const invalidDetails = Object.keys(errors).length > 0;
  const hasItems = items.length > 0;
  const detailsVisible = showDetails || invalidDetails;
  const busy = status === "saving" || status === "saved";
  const date = new Date(details.date + "T00:00:00");
  const label = formatWorkoutDate(details.date);

  function edit(field: keyof typeof details, value: string) {
    if (hasItems) setShowDetails(true);
    setDetails({ ...details, [field]: value });
    setStatus("idle");
  }

  async function save() {
    // The server can confirm a lost response even if midnight passed with the dialog open.
    if (
      !month ||
      !requestId.current ||
      busy ||
      focusedCardioId ||
      !goals ||
      (invalidDetails && status !== "unavailable")
    )
      return;
    setStatus("saving");
    const result = await createPlan(
      {
        ...details,
        ...(goals.length && { exercises: goals }),
        requestId: requestId.current,
        copyFrom: source?.id,
        utcOffsetMinutes: -new Date().getTimezoneOffset(),
      },
      csrfToken,
      sessionSignal,
    );
    if (sessionSignal.aborted) return;
    if (result === "unauthorized") return endSession();
    if (result === "forbidden") checkSession();
    // Back navigation may have loaded the month before the insert committed.
    if (!form.current) {
      if (result === "saved" || result === "unavailable") month.refresh();
      return;
    }
    setStatus(result);
    if (result === "saved") {
      month.select(date);
      router.replace(calendar.href);
    }
  }

  if (picking)
    return (
      <PlanPicker
        user={user}
        csrfToken={csrfToken}
        name={details.name}
        date={label ? details.date : ""}
        items={items}
        add={(exercises) => {
          setShowDetails(false);
          add(exercises);
        }}
        close={() => setPicking(false)}
      />
    );

  function toggleDetails() {
    setShowDetails(!showDetails);
    if (!showDetails)
      requestAnimationFrame(() => {
        fieldsRef.current?.scrollIntoView({ block: "nearest" });
        fieldsRef.current?.querySelector("input")?.focus({ preventScroll: true });
      });
  }

  const fields = (
    <fieldset ref={fieldsRef} className={styles.details} disabled={busy}>
      <PlanFields details={details} errors={errors} edit={edit}>
        <TextField
          type="date"
          label="Дата"
          dateLabel={label && label + " года"}
          required
          min={today ?? undefined}
          value={details.date}
          onChange={(event) => edit("date", event.target.value)}
          error={errors.date}
        />
      </PlanFields>
    </fieldset>
  );
  const addButton = (
    <Button variant="secondary" disabled={busy} onClick={() => setPicking(true)}>
      {items.length > 1 ? "Добавить ещё" : "Добавить упражнение"}
    </Button>
  );
  const hint = focusedCardioId
    ? "Можно указать время, дистанцию или оставить оба поля пустыми."
    : "Все цели необязательны. Можно сохранить только список упражнений.";

  return (
    <>
      <PlanHeader
        copying={!!source}
        date={label ? details.date : undefined}
        name={hasItems ? details.name : undefined}
        onBack={focusedCardioId ? expand : undefined}
      />
      <form
        className={styles.form}
        data-filled={hasItems}
        data-cardio={!!focusedCardioId}
        ref={form}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        {hasItems ? (
          <section className={styles.blocks} aria-label="Упражнения плана">
            <PlanBlocks
              items={items}
              onChange={updateItems}
              locked={busy}
              focusedCardioId={focusedCardioId}
              onExpand={expand}
            />
            <p className={styles.hint}>{focusedCardioId ? hint : "Все цели необязательны."}</p>
          </section>
        ) : (
          fields
        )}
        <aside className={styles.panel} aria-label="План тренировки">
          {hasItems ? (
            <>
              <div className={styles.summary}>
                {label && <strong>{longDate(date)}</strong>}
                {items.map((block) => (
                  <div key={block.id} className={styles.row}>
                    <span>{block.exercise.name}</span>
                    <span>{planBlockSummary(block)}</span>
                  </div>
                ))}
                <p>{hint}</p>
              </div>
              {detailsVisible && fields}
            </>
          ) : (
            <EmptyState
              title="Пока нет упражнений"
              description="Можно сохранить только дату или добавить упражнения без целей."
              action={addButton}
            />
          )}
          <div className={styles.actions} ref={actions}>
            {status === "invalid" && (
              <p role="alert">
                Проверьте дату и состав плана. Если упражнение изменилось, добавьте его заново.
              </p>
            )}
            {status === "conflict" && (
              <p role="alert">План уже сохранён с другими данными. Проверьте запись в календаре.</p>
            )}
            {status === "forbidden" && (
              <p role="alert">Не удалось подтвердить запрос. Повторите попытку.</p>
            )}

            {focusedCardioId ? (
              <Button onClick={expand}>Вернуться к плану</Button>
            ) : (
              <>
                {hasItems && (
                  <div className={styles.editActions}>
                    {addButton}
                    {!invalidDetails && (
                      <Button
                        className={styles.toggle}
                        variant="secondary"
                        disabled={busy}
                        aria-expanded={showDetails}
                        aria-label="Название, дата и заметки"
                        title="Название, дата и заметки"
                        onClick={toggleDetails}
                      >
                        <PencilIcon />
                        <span>Название, дата и заметки</span>
                      </Button>
                    )}
                  </div>
                )}
                <Button type="submit" disabled={!month || busy || invalidDetails || !goals}>
                  {busy ? "Сохраняем…" : "Сохранить план"}
                </Button>
              </>
            )}
          </div>
        </aside>
      </form>
      {status === "unavailable" && (
        <WorkoutDialog
          title="План не сохранён"
          descriptionId="plan-error"
          locked={false}
          close={() => setStatus("idle")}
          closeLabel="Вернуться к плану"
        >
          <p id="plan-error">
            Не удалось сохранить тренировку на {dayMonth.format(date)}. Все поля остались
            заполненными. Проверьте соединение и попробуйте ещё раз.
          </p>
          <Button onClick={save}>Повторить</Button>
        </WorkoutDialog>
      )}
    </>
  );
}
