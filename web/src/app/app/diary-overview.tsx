"use client";

import { useEffect, useState } from "react";
import { useSession } from "../../features/auth/session-sync";
import { useCalendarRevision } from "../../features/calendar/calendar";
import { homeState, readOverview, type WorkoutOverview } from "../../features/workouts/overview";
import { useWorkout } from "../../features/workouts/workout";
import { EmptyState, ErrorState } from "../../shared/ui";
import { ActiveWorkoutCard, ContinueWorkoutLink } from "./active-workout-card";
import { WeekOverview } from "./date-grid";
import { localDateKey } from "./dates";
import { LastCompletedWorkout, PreviousWorkoutCard } from "./last-completed-workout";
import Loading from "./loading";
import { home } from "./sections";
import { StartWorkoutButton } from "./start-workout";
import { TodayPlan } from "./today-plan";
import { useToday } from "./use-today";
import styles from "./diary-overview.module.css";

function DiaryAction({
  overview,
  today,
  onRefresh,
}: {
  overview: WorkoutOverview;
  today: Date;
  onRefresh: () => void;
}) {
  const { editor } = useWorkout();
  const state = homeState(overview, editor.confirmed, editor.dirty ? editor.active(null) : null);
  switch (state.kind) {
    case "active":
      return <ActiveWorkoutCard record={state.record} />;
    case "planned":
      return <TodayPlan plans={overview.plans} today={today} />;
    case "completed":
      return <LastCompletedWorkout record={state.record} onRefresh={onRefresh} />;
    case "first":
      return (
        <EmptyState
          variant="hero"
          eyebrow="Первая запись"
          title="Начните тренировку"
          description="Добавьте упражнение и запишите первый подход. Результаты появятся в календаре."
          action={<StartWorkoutButton variant="highlight" />}
        />
      );
  }
}

function DailyOverview({ today }: { today: Date }) {
  const { checkSession, sessionSignal } = useSession();
  const { status, startTarget, canResume, reportActivity, editor } = useWorkout();
  const date = localDateKey(today);
  const revision = useCalendarRevision();
  const [loadedRevision, setLoadedRevision] = useState(revision);
  const [result, setResult] = useState<WorkoutOverview | "unavailable" | null>(null);
  const overview = result && result !== "unavailable" ? result : undefined;
  // Another tab can finish or cancel the workout while the diary is open.
  const retired = !!overview?.activeWorkout && editor.retiredIds.has(overview.activeWorkout.id);
  const loading = result === null || retired;

  const [previousStatus, setPreviousStatus] = useState(status);
  if (status !== previousStatus) {
    setPreviousStatus(status);
    if (
      typeof startTarget === "object" &&
      startTarget.status === "planned" &&
      (status === "plan_changed" ||
        status === "plan_exercise_changed" ||
        status === "missing" ||
        status === "workout_active")
    )
      setResult(null);
  }

  useEffect(() => {
    // Keep the plan picker mounted while a late save refreshes the same day.
    if (!loading && loadedRevision === revision) return;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, sessionSignal]);
    void readOverview(date, signal).then((data) => {
      if (signal.aborted) return;
      setLoadedRevision(revision);
      if (typeof data === "string") {
        if (data === "unauthorized") checkSession();
        reportActivity("unavailable");
        setResult("unavailable");
      } else {
        reportActivity(data.activeWorkout);
        setResult(data);
      }
    });
    return () => controller.abort();
  }, [
    date,
    loading,
    revision,
    loadedRevision,
    checkSession,
    sessionSignal,
    reportActivity,
    editor.retiredIds,
  ]);

  if (loading && !canResume) return <Loading />;
  return (
    <>
      <div className={styles.weekColumn}>
        <WeekOverview today={today} overview={overview} />
        {overview?.activeWorkout && overview.lastCompleted && (
          <PreviousWorkoutCard record={overview.lastCompleted} />
        )}
      </div>
      {overview ? (
        <DiaryAction overview={overview} today={today} onRefresh={() => setResult(null)} />
      ) : (
        canResume && (
          <EmptyState
            variant="hero"
            title="Тренировка идёт"
            description="Вернитесь к записи и продолжите с того места, где остановились."
            action={<ContinueWorkoutLink />}
          />
        )
      )}
      {result === "unavailable" && (
        <ErrorState title={home.error} onRetry={() => setResult(null)} />
      )}
    </>
  );
}

export function DiaryOverview() {
  const today = useToday();
  return today ? <DailyOverview key={localDateKey(today)} today={today} /> : <Loading />;
}
