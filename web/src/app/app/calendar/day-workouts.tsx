"use client";

import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { useSession } from "../../../features/auth/session-sync";
import { PlanTechnique } from "../../../features/workouts/plan-technique";
import { useCalendar } from "../../../features/calendar/calendar";
import type { CalendarWorkout, PlanSummary } from "../../../features/calendar/api";
import { completedResult, missedExercises, planStatus } from "../../../features/calendar/labels";
import { formatWorkoutDate, recordName } from "../../../features/workouts/details";
import { displayValue } from "../../../features/workouts/metrics";
import { readPlan, type Plan } from "../../../features/workouts/plans";
import { useWorkout } from "../../../features/workouts/workout";
import { WorkoutDialog } from "../../../features/workouts/workout-dialog";
import { Badge, Button, ButtonLink } from "../../../shared/ui";
import { dayMonth, localDateKey, longDate } from "../dates";
import { completedWorkout, editPlan, newPlan } from "../sections";
import { RepeatWorkoutButton } from "../repeat-workout";
import { CopyPlanButton } from "../workouts/plans/copy-plan";
import { StartWorkoutButton } from "../start-workout";
import { MovePlan } from "./move-plan";
import styles from "./day-workouts.module.css";

type Props = {
  workouts: CalendarWorkout[];
  emptyDescription?: string;
  activeDate?: string;
  selected: Date;
  today: Date;
  csrfToken: string;
};

const noExercises = "Упражнения пока не добавлены";

function EditPlanLink({ plan }: { plan: PlanSummary }) {
  return (
    <ButtonLink
      variant="secondary"
      prefetch={false}
      href={editPlan.href.replace("[id]", plan.id)}
      aria-label={`Изменить план «${recordName(plan)}»`}
    >
      Изменить план
    </ButtonLink>
  );
}

function Goals({ exercise }: { exercise: Plan["exercises"][number] }) {
  if ("cardio" in exercise) {
    const { durationMinutes, distanceMeters } = exercise.cardio;
    return (
      <dl>
        <div className={styles.row}>
          <dt>Длительность</dt>
          <dd>{durationMinutes === null ? "—" : durationMinutes + " мин"}</dd>
        </div>
        <div className={styles.row}>
          <dt>Дистанция</dt>
          <dd>
            {distanceMeters === null ? "—" : displayValue("distanceMeters", distanceMeters) + " км"}
          </dd>
        </div>
      </dl>
    );
  }
  if (!exercise.sets.length) return null;
  return (
    <table aria-label={exercise.name}>
      <thead>
        <tr>
          <th scope="col">Подход</th>
          <th scope="col">{exercise.isBodyweight ? "Доп. вес, кг" : "Вес, кг"}</th>
          <th scope="col">Повторы</th>
        </tr>
      </thead>
      <tbody>
        {exercise.sets.map((set, index) => (
          <tr key={set.id}>
            <th scope="row">{index + 1}</th>
            <td>{displayValue("weightGrams", set.weightGrams) || "—"}</td>
            <td>{set.reps ?? "—"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

type DialogProps = {
  summary: PlanSummary;
  date: string;
  status: string;
  missed: boolean;
  compact?: boolean;
  close: () => void;
};

function PlanDialog({ summary, date, status, missed, compact, close }: DialogProps) {
  const descriptionId = useId();
  const { sessionSignal, checkSession } = useSession();
  const [result, setResult] = useState<Plan | "unavailable" | null>(null);
  const loading = result === null;
  useEffect(() => {
    if (!loading) return;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, sessionSignal]);
    void readPlan(summary.id, signal).then((plan) => {
      if (signal.aborted) return;
      if (plan === "unauthorized") checkSession();
      setResult(typeof plan === "string" || plan.date !== date ? "unavailable" : plan);
    });
    return () => controller.abort();
  }, [summary.id, date, loading, sessionSignal, checkSession]);

  const plan = result && result !== "unavailable" ? result : summary;
  return (
    <WorkoutDialog
      title={recordName(plan)}
      descriptionId={descriptionId}
      locked={false}
      close={close}
      closeLabel="Закрыть"
    >
      <p id={descriptionId} className={styles.row}>
        <time dateTime={date}>{formatWorkoutDate(date)}</time>
        <Badge>{status}</Badge>
      </p>
      {plan.notes.trim() && <p className={styles.notes}>{plan.notes}</p>}
      {plan.exercises.length ? (
        <ol className={styles.exercises} aria-label="Упражнения">
          {plan.exercises.map((exercise, index) => {
            if (typeof exercise === "string") return <li key={index}>{exercise}</li>;
            return (
              <li key={exercise.id}>
                <PlanTechnique block={exercise}>
                  <strong>{exercise.name}</strong>
                </PlanTechnique>
                <Goals exercise={exercise} />
              </li>
            );
          })}
        </ol>
      ) : (
        <p>{noExercises}</p>
      )}
      {loading && <p role="status">Загружаем цели…</p>}
      {result === "unavailable" && (
        <>
          <p role="alert">Не удалось загрузить цели.</p>
          <Button onClick={() => setResult(null)}>Повторить</Button>
        </>
      )}
      {(missed || compact) && <EditPlanLink plan={summary} />}
      {compact && (
        <>
          <ButtonLink variant="secondary" href={`${newPlan.href}?date=${date}`}>
            Запланировать ещё
          </ButtonLink>
          <CopyPlanButton source={{ ...summary, date }} />
        </>
      )}
    </WorkoutDialog>
  );
}

export function DayWorkouts({
  workouts,
  emptyDescription,
  activeDate,
  selected,
  today,
  csrfToken,
}: Props) {
  const titleId = useId();
  const { canResume } = useWorkout();
  const movedPlan = useCalendar()?.movedPlan;
  const [plan, setPlan] = useState<PlanSummary | null>(null);
  const [moving, setMoving] = useState<PlanSummary | null>(null);
  const missed = selected < today;
  const isToday = selected.getTime() === today.getTime();
  const canStartToday = isToday && canResume === false;
  const hasPlan = workouts.some((item) => item.status === "planned");
  const status = planStatus(selected, today);
  const date = localDateKey(selected);
  const onlyPlan =
    activeDate && selected > today && workouts.length === 1 && workouts[0].status === "planned"
      ? workouts[0]
      : null;
  if (onlyPlan || (activeDate && isToday && !workouts.length)) {
    return (
      <section className={styles.card} aria-labelledby={titleId}>
        <div className={styles.compact}>
          <h2 id={titleId}>
            {onlyPlan ? recordName(onlyPlan) : "Сегодня"}
            <time dateTime={date}>
              {onlyPlan ? `План на ${dayMonth.format(selected)}` : longDate(selected)}
            </time>
          </h2>
          {onlyPlan ? (
            <Button variant="secondary" aria-haspopup="dialog" onClick={() => setPlan(onlyPlan)}>
              Открыть план
            </Button>
          ) : (
            <ButtonLink variant="secondary" href={`${newPlan.href}?date=${date}`}>
              Запланировать
            </ButtonLink>
          )}
        </div>
        {plan && (
          <PlanDialog
            summary={plan}
            date={date}
            status={status}
            missed={false}
            compact
            close={() => setPlan(null)}
          />
        )}
      </section>
    );
  }
  const addPlan = !missed && (
    <ButtonLink variant={hasPlan ? "secondary" : "primary"} href={`${newPlan.href}?date=${date}`}>
      {hasPlan ? "Запланировать ещё" : "Запланировать тренировку"}
    </ButtonLink>
  );

  return (
    <section className={styles.card} aria-labelledby={titleId}>
      <div className={styles.dayHeading}>
        <h2 id={titleId} data-today={isToday}>
          {isToday && "Сегодня"}
          <time dateTime={date}>{longDate(selected)}</time>
        </h2>
        {isToday && (hasPlan ? addPlan : <Badge>Нет планов</Badge>)}
      </div>
      {emptyDescription && <p className={styles.empty}>{emptyDescription}</p>}
      <ul className={styles.list} hidden={!workouts.length}>
        {workouts.map((item) => (
          <li key={item.id}>
            {item.status === "completed" ? (
              <>
                <Link
                  className={styles.completed}
                  href={completedWorkout.href.replace("[id]", item.id)}
                  prefetch={false}
                >
                  <span className={styles.details}>
                    <strong>{recordName(item)}</strong>
                    <span>{completedResult(item.result)}</span>
                  </span>
                </Link>
                <RepeatWorkoutButton
                  className={styles.repeat}
                  source={{
                    id: item.id,
                    version: item.version,
                    name: item.name,
                    date,
                    status: item.status,
                  }}
                />
              </>
            ) : (
              <>
                <button
                  type="button"
                  className={styles.plan}
                  aria-haspopup="dialog"
                  onClick={(event) => {
                    event.currentTarget.focus({ preventScroll: true });
                    setPlan(item);
                  }}
                >
                  <span className={styles.row}>
                    <strong>{recordName(item)}</strong>
                    <Badge>{status}</Badge>
                  </span>
                  {missed && item.exercises.length ? (
                    <span className={styles.goals}>
                      {missedExercises(item.exercises, item.goals).map((text, index) => (
                        <span key={index}>{text}</span>
                      ))}
                    </span>
                  ) : (
                    <span>{item.exercises.join(", ") || noExercises}</span>
                  )}
                </button>
                {movedPlan?.id === item.id && (
                  <p role="status" className={styles.moved}>
                    План перенесён с {dayMonth.format(new Date(movedPlan.from + "T00:00:00"))}.
                  </p>
                )}
                <div className={styles.planActions}>
                  {(missed || canStartToday) && (
                    <StartWorkoutButton
                      plan={{
                        id: item.id,
                        version: item.version,
                        name: item.name,
                        date,
                        status: item.status,
                      }}
                      aria-description={recordName(item)}
                    >
                      {missed ? "Начать сегодня" : "Начать по плану"}
                    </StartWorkoutButton>
                  )}
                  {missed ? (
                    <Button
                      variant="secondary"
                      aria-description={recordName(item)}
                      aria-haspopup="dialog"
                      onClick={(event) => {
                        event.currentTarget.focus({ preventScroll: true });
                        setMoving(item);
                      }}
                    >
                      Перенести
                    </Button>
                  ) : (
                    <EditPlanLink plan={item} />
                  )}
                  {selected > today && workouts.length === 1 && addPlan}
                  <CopyPlanButton source={{ ...item, date }} />
                </div>
              </>
            )}
          </li>
        ))}
      </ul>
      {missed && !workouts.length && date !== activeDate && (
        <StartWorkoutButton date={date}>Добавить за {dayMonth.format(selected)}</StartWorkoutButton>
      )}
      {(!hasPlan || (selected > today && workouts.length > 1)) && addPlan}
      {canStartToday && !hasPlan && (
        <StartWorkoutButton variant="secondary">Начать тренировку</StartWorkoutButton>
      )}
      {moving && (
        <MovePlan
          source={{ ...moving, date }}
          csrfToken={csrfToken}
          close={() => setMoving(null)}
        />
      )}
      {plan && (
        <PlanDialog
          key={plan.id}
          summary={plan}
          date={date}
          status={status}
          missed={missed}
          close={() => setPlan(null)}
        />
      )}
    </section>
  );
}
