"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useSession } from "../../../../features/auth/session-sync";
import { useCalendar } from "../../../../features/calendar/calendar";
import { planStatus } from "../../../../features/calendar/labels";
import type { Profile } from "../../../../features/profile/api";
import { fieldErrors, formatWorkoutDate } from "../../../../features/workouts/details";
import { PlanTechnique } from "../../../../features/workouts/plan-technique";
import { PlanBlocks, planBlockSummary } from "../../../../features/workouts/plan-blocks";
import {
  changePlan,
  matchesPlan,
  type Plan,
  type PlanChange,
} from "../../../../features/workouts/plans";
import { Badge, Button, ButtonLink, EmptyState } from "../../../../shared/ui";
import { localDateKey, longDate } from "../../dates";
import { PlanHeader } from "../../diary-shell";
import { calendar, editPlan } from "../../sections";
import { useActionsHeight } from "../use-actions-height";
import { PlanFields } from "./plan-fields";
import { PlanPicker } from "./plan-picker";
import { PlanConfirmation } from "./plan-confirmation";
import { usePlanExercises } from "./use-plan-exercises";
import styles from "./plan.module.css";

type Props = { plan: Plan; csrfToken: string; user: Profile };
type Status = "idle" | "saving" | Awaited<ReturnType<typeof changePlan>>;

export function PlanEditor({ plan, csrfToken, user }: Props) {
  const router = useRouter();
  const month = useCalendar();
  const { checkSession, endSession, sessionSignal, reload } = useSession();
  const [details, setDetails] = useState({ name: plan.name, date: plan.date, notes: plan.notes });
  const [editing, setEditing] = useState(false);
  const [dialog, setDialog] = useState<"move" | "delete" | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const form = useRef<HTMLFormElement>(null);
  const restored = useRef(false);
  const { items, goals, picking, setPicking, focusedCardioId, expand, add, updateItems } =
    usePlanExercises(form, () => setStatus("idle"), plan);
  const actions = useActionsHeight(form, !picking);
  const date = new Date(plan.date + "T00:00:00");
  const errors = fieldErrors(details);
  const valid = !!goals && !Object.keys(errors).length;
  const busy = status === "saving" || status === "saved";
  const stale = status === "conflict" || status === "missing";
  const locked = busy || stale;
  const retry = status === "unavailable" || status === "forbidden";
  const error =
    status === "unavailable"
      ? "Не удалось подтвердить изменения. Проверьте соединение и попробуйте ещё раз."
      : status === "forbidden"
        ? "Не удалось подтвердить запрос. Повторите попытку."
        : status === "invalid"
          ? "Проверьте дату и состав плана. Если упражнение изменилось, добавьте его заново."
          : "";

  useEffect(() => {
    if (!month || restored.current) return;
    restored.current = true;
    if (localDateKey(month.selected) !== plan.date) month.select(new Date(plan.date + "T00:00:00"));
  }, [month, plan.date]);

  async function send(target = plan.date) {
    if (!month || locked || editing) return;
    let change: PlanChange;
    if (dialog === "delete") {
      change = { method: "DELETE", version: plan.version };
    } else {
      if (!valid || !goals) return;
      change = {
        method: "PUT",
        input: {
          ...details,
          date: target,
          exercises: goals,
          version: plan.version,
          utcOffsetMinutes: -new Date().getTimezoneOffset(),
        },
      };
    }
    setStatus("saving");
    const result = await changePlan(plan.id, change, csrfToken, sessionSignal);
    if (sessionSignal.aborted) return;
    if (result === "unauthorized") return endSession();
    if (result === "forbidden") checkSession();
    if (!form.current) {
      month.refresh();
      return;
    }
    setStatus(result);
    if (result === "conflict" || result === "missing") {
      setDialog(null);
      month.refresh();
    }
    if (result === "saved") {
      month.select(
        new Date(target + "T00:00:00"),
        target !== plan.date ? { id: plan.id, from: plan.date } : undefined,
      );
      month.refresh();
      router.replace(calendar.href);
    }
  }

  function show(action: "move" | "delete" | null) {
    setStatus("idle");
    setDialog(action);
  }

  if (picking)
    return (
      <PlanPicker
        user={user}
        csrfToken={csrfToken}
        name={details.name}
        date={plan.date}
        items={items}
        add={add}
        close={() => setPicking(false)}
      />
    );

  function toggleExercises() {
    setEditing(!editing);
    window.scrollTo(0, 0);
  }
  const move = () => show("move");

  return (
    <>
      <PlanHeader
        date={plan.date}
        name={editing ? "Упражнения плана" : editPlan.title}
        onBack={focusedCardioId ? expand : editing ? toggleExercises : undefined}
      />
      <form
        className={styles.form}
        ref={form}
        data-filled="true"
        data-cardio={!!focusedCardioId}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (!dialog) void send();
        }}
      >
        <div className={styles.blocks}>
          {editing && !items.length ? (
            <EmptyState
              title="Пока нет упражнений"
              description="Добавьте упражнения из каталога или оставьте план без целей."
            />
          ) : editing ? (
            <>
              <PlanBlocks
                items={items}
                onChange={updateItems}
                locked={false}
                focusedCardioId={focusedCardioId}
                onExpand={expand}
              />
              <p className={styles.hint}>Все цели необязательны.</p>
            </>
          ) : (
            <>
              <fieldset className={styles.details} disabled={locked}>
                <PlanFields
                  details={details}
                  errors={errors}
                  edit={(field, value) => {
                    setDetails({ ...details, [field]: value });
                    setStatus("idle");
                  }}
                >
                  <button
                    type="button"
                    className={styles.date}
                    onClick={move}
                    aria-label="Дата"
                    aria-describedby="plan-date"
                    aria-haspopup="dialog"
                  >
                    Дата
                    <span id="plan-date">{formatWorkoutDate(plan.date)} года</span>
                  </button>
                </PlanFields>
              </fieldset>
              <section aria-label="Упражнения плана" className={styles.composition}>
                <div className={styles.row}>
                  <h2>Упражнения</h2>
                  <button type="button" onClick={toggleExercises} disabled={locked}>
                    Изменить
                  </button>
                </div>
                {items.length ? (
                  items.map((item) => (
                    <PlanTechnique key={item.id} block={item}>
                      <span className={styles.exerciseLabel}>
                        {item.exercise.name}
                        <small>{planBlockSummary(item)}</small>
                      </span>
                    </PlanTechnique>
                  ))
                ) : (
                  <p>Упражнения пока не добавлены</p>
                )}
                {!goals && <p role="alert">Проверьте цели упражнений.</p>}
              </section>
            </>
          )}
        </div>
        <aside className={styles.panel} aria-label="План тренировки">
          <div className={styles.summary}>
            {month && <Badge>{planStatus(date, month.today)}</Badge>}
            <strong>{longDate(date)}</strong>
            <p>
              {editing
                ? "Все цели необязательны."
                : "Можно перенести тренировку на другой день вместе с упражнениями и целями."}
            </p>
          </div>
          <div ref={actions} className={styles.actions}>
            {editing ? (
              focusedCardioId ? (
                <Button onClick={expand}>Вернуться к плану</Button>
              ) : (
                <>
                  <Button variant="secondary" onClick={() => setPicking(true)}>
                    {items.length ? "Добавить ещё" : "Добавить упражнение"}
                  </Button>
                  <Button onClick={toggleExercises} disabled={!goals}>
                    Готово
                  </Button>
                </>
              )
            ) : status === "missing" ? (
              <>
                <p role="alert">План больше недоступен.</p>
                <ButtonLink href={calendar.href} replace>
                  Открыть календарь
                </ButtonLink>
              </>
            ) : status === "conflict" ? (
              <>
                <p role="alert">
                  План изменён на другом устройстве или в другой вкладке. При загрузке актуальной
                  версии ваши правки будут потеряны.
                </p>
                <Button onClick={reload}>Загрузить актуальную версию</Button>
              </>
            ) : (
              <>
                {!dialog && error && <p role="alert">{error}</p>}
                <div className={styles.management}>
                  <Button
                    variant="secondary"
                    disabled={!month || busy}
                    aria-haspopup="dialog"
                    onClick={move}
                  >
                    Перенести
                  </Button>
                  <Button
                    className={styles.remove}
                    disabled={!month || busy}
                    aria-haspopup="dialog"
                    onClick={() => show("delete")}
                  >
                    Удалить план
                  </Button>
                </div>
                <Button type="submit" disabled={!month || !valid || busy}>
                  {busy && !dialog
                    ? "Сохраняем…"
                    : retry && !dialog
                      ? "Повторить"
                      : "Сохранить изменения"}
                </Button>
              </>
            )}
          </div>
        </aside>
      </form>
      {dialog && month && (
        <PlanConfirmation
          plan={plan}
          action={dialog}
          today={month.today}
          dirty={!!goals && !matchesPlan(plan, { ...details, exercises: goals })}
          valid={valid}
          busy={busy}
          error={error}
          retry={retry}
          close={() => show(null)}
          confirm={send}
        />
      )}
    </>
  );
}
