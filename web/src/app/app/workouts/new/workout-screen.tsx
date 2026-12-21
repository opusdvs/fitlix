"use client";

import { useRef, useState } from "react";
import { validInputs, type ActiveWorkout } from "../../../../features/workouts/api";
import { nextAction, type ResultTarget } from "../../../../features/workouts/actions";
import { validCardio } from "../../../../features/workouts/cardio";
import { completionSummary } from "../../../../features/workouts/completion";
import { CancelWorkoutButton } from "../../../../features/workouts/workout-cancellation";
import { FinishWorkoutButton } from "../../../../features/workouts/workout-completion";
import { compareWorkouts } from "../../../../features/workouts/compare-workouts";
import { ReviewChanges } from "../../../../features/workouts/workout-conflict";
import { recoveryHint } from "../../../../features/workouts/recovery-hint";
import { setCompleted } from "../../../../features/workouts/sets";
import { useWorkoutList } from "../../../../features/workouts/workout";
import {
  useWorkoutDetails,
  WorkoutDetails,
  WorkoutDetailsButton,
} from "../../../../features/workouts/workout-details";
import { WorkoutList } from "../../../../features/workouts/workout-list";
import { Button, ButtonLink, PlusIcon } from "../../../../shared/ui";
import { WorkoutHeader } from "../../diary-shell";
import { calendar, exercises, home, summary } from "../../sections";
import { StartWorkoutButton, StartWorkoutError } from "../../start-workout";
import { useActionsHeight } from "../use-actions-height";
import styles from "./workout-screen.module.css";

const catalogHref = `${exercises.href}?from=workout`;

export function WorkoutScreen({ initial }: { initial: ActiveWorkout | null }) {
  const list = useWorkoutList(initial);
  const { active, items } = list;
  const plan = active?.sourcePlan;
  const details = useWorkoutDetails(active);
  const comparison =
    active && details.conflict ? compareWorkouts(active, details.conflict) : undefined;
  const [lastEdit, setLastEdit] = useState<ResultTarget | null>(null);
  const action = active && nextAction(items, lastEdit);
  const results = active ? completionSummary(items) : [];
  const valid = !Object.keys(details.errors).length && validInputs(items);
  const start = active ? null : <StartWorkoutButton />;
  const cancel = active && (
    <CancelWorkoutButton
      key={`cancel-${active.id}`}
      workout={active}
      returnHref={plan ? calendar.href : home.href}
    />
  );
  const info = active ? (
    <WorkoutDetails workout={active} details={details}>
      {!plan && cancel}
    </WorkoutDetails>
  ) : (
    <StartWorkoutError />
  );
  const exerciseList = (
    <WorkoutList
      list={list}
      comparison={comparison}
      recoveryHint={list.restored ? recoveryHint(items, action) : undefined}
      catalogHref={catalogHref}
      startAction={start}
      emptyAction={plan && cancel}
      onResultFocus={setLastEdit}
    />
  );
  const recording = useRef<HTMLDivElement>(null);
  const showPanel = items.length > 0 || !!comparison;
  const actions = useActionsHeight(recording, showPanel);

  function handleAction() {
    if (!action) return;
    const { blockId, setId, field } = action;
    if (!field) {
      if (setId === null) {
        list.editCardio(blockId, (result) =>
          result.durationMinutes !== null && validCardio(result)
            ? { ...result, completed: true }
            : result,
        );
      } else {
        list.editSets(blockId, (sets) => setCompleted(sets, setId, true));
      }
      return;
    }
    const row = setId === null ? "" : ` [data-set="${setId}"]`;
    const input = recording.current?.querySelector<HTMLInputElement>(
      `[data-block="${blockId}"]${row} [data-field="${field}"]`,
    );
    input?.focus({ preventScroll: true });
    input?.scrollIntoView({ block: "nearest" });
  }

  function actionLabel() {
    if (!action) return null;
    if (action.setId !== null)
      return `${action.field ? "Ввести" : "Отметить"} подход ${action.number}`;
    if (action.field === "durationMinutes") return "Ввести время";
    if (action.field === "distanceMeters") return "Исправить дистанцию";
    const name = items[action.blockIndex].exercise.name;
    return name === "Бег" ? "Отметить бег выполненным" : `Отметить «${name}»`;
  }

  return (
    <>
      <WorkoutHeader active={active}>
        {details.toggle && <WorkoutDetailsButton toggle={details.toggle} />}
      </WorkoutHeader>
      {showPanel ? (
        <div
          className={styles.recording}
          data-compact={list.restored || !!comparison}
          ref={recording}
        >
          <aside className={styles.panel} aria-label="Запись тренировки">
            {info}
            <div className={styles.actions} ref={actions}>
              {comparison && details.conflict ? (
                <ReviewChanges comparison={comparison} confirmed={details.conflict} valid={valid} />
              ) : (
                <>
                  <ButtonLink
                    href={catalogHref}
                    variant={start || action || results.length ? "secondary" : "primary"}
                  >
                    <PlusIcon />
                    Добавить упражнение
                  </ButtonLink>
                  {start}
                  {active && results.length > 0 && (
                    <FinishWorkoutButton
                      key={`finish-${active.id}`}
                      workout={active}
                      results={results}
                      partial={!!action}
                      valid={valid && !list.pendingSelection.length}
                      summaryHref={summary.href.replace("[id]", active.id)}
                    />
                  )}
                  {action && (
                    <Button
                      className={action.field ? undefined : styles.mark}
                      aria-description={`«${items[action.blockIndex].exercise.name}», позиция ${action.blockIndex + 1}`}
                      disabled={list.locked}
                      onClick={handleAction}
                    >
                      {actionLabel()}
                    </Button>
                  )}
                  {plan && cancel}
                </>
              )}
            </div>
          </aside>
          {exerciseList}
        </div>
      ) : (
        <>
          {info}
          {exerciseList}
        </>
      )}
    </>
  );
}
