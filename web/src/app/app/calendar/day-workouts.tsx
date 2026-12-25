"use client";

import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { useSession } from "../../../features/auth/session-sync";
import { PlanExerciseIcon } from "../../../features/exercises/exercise-icon";
import { useCalendar } from "../../../features/calendar/calendar";
import type { CalendarWorkout, PlanSummary } from "../../../features/calendar/api";
import { completedResult, missedExercises, planStatus } from "../../../features/calendar/labels";
import { formatWorkoutDate, recordName } from "../../../features/workouts/details";
import { displayValue } from "../../../features/workouts/metrics";
import { readPlan, type Plan } from "../../../features/workouts/plans";
import { WorkoutDialog } from "../../../features/workouts/workout-dialog";
import { Badge, Button, ButtonLink } from "../../../shared/ui";
import { dayMonth, localDateKey, longDate } from "../dates";
import { completedWorkout, editPlan, newPlan } from "../sections";
import { RepeatWorkoutButton } from "../repeat-workout";
import { StartWorkoutButton } from "../start-workout";
import { MovePlan } from "./move-plan";
import styles from "./day-workouts.module.css";

type Props = { workouts: CalendarWorkout[]; selected: Date; today: Date; csrfToken: string };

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
  close: () => void;
};

function PlanDialog({ summary, date, status, missed, close }: DialogProps) {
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
            const item = typeof exercise === "string" ? { id: index, name: exercise } : exercise;
            return (
              <li key={item.id}>
                <div className={styles.exerciseTitle}>
                  <PlanExerciseIcon exercise={item} />
                  <strong>{item.name}</strong>
                </div>
                {typeof exercise !== "string" && <Goals exercise={exercise} />}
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
      {missed && <EditPlanLink plan={summary} />}
    </WorkoutDialog>
  );
}

export function DayWorkouts({ workouts, selected, today, csrfToken }: Props) {
  const titleId = useId();
  const movedPlan = useCalendar()?.movedPlan;
  const [plan, setPlan] = useState<PlanSummary | null>(null);
  const [moving, setMoving] = useState<PlanSummary | null>(null);
  const missed = selected < today;
  const status = planStatus(selected, today);
  const date = localDateKey(selected);
  const addPlan = selected > today && (
    <ButtonLink variant="secondary" href={`${newPlan.href}?date=${date}`}>
      Запланировать ещё
    </ButtonLink>
  );

  return (
    <section className={styles.card} aria-labelledby={titleId}>
      <h2 id={titleId}>
        <time dateTime={date}>{longDate(selected)}</time>
      </h2>
      <ul className={styles.list}>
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
                  {selected <= today && (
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
                  {workouts.length === 1 && addPlan}
                </div>
              </>
            )}
          </li>
        ))}
      </ul>
      {(workouts.length !== 1 || workouts[0].status !== "planned") && addPlan}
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
