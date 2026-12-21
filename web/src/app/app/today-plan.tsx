"use client";

import { useState } from "react";
import { recordName } from "../../features/workouts/details";
import { overviewMetrics, type OverviewPlan } from "../../features/workouts/overview";
import { useWorkout } from "../../features/workouts/workout";
import { localDateKey } from "./dates";
import { OverviewCard } from "./overview-card";
import { StartWorkoutButton } from "./start-workout";
import styles from "./today-plan.module.css";

export function TodayPlan({ plans, today }: { plans: OverviewPlan[]; today: Date }) {
  const { status, startTarget, clearStartError } = useWorkout();
  const [selected, setSelected] = useState(
    typeof startTarget === "object" && startTarget.status === "planned"
      ? startTarget.id
      : plans[0].id,
  );
  const index = Math.max(
    0,
    plans.findIndex(({ id }) => id === selected),
  );
  const plan = plans[index];
  const { id, version, name, exercises } = plan;
  const date = localDateKey(today);

  return (
    <OverviewCard
      compact
      title="Тренировка на сегодня"
      date={date}
      exercises={exercises}
      formatMetric={overviewMetrics}
      heading={
        plans.length > 1 ? (
          <div className={styles.picker}>
            <span aria-hidden="true">
              {index + 1}. {recordName(plan)}
            </span>
            <select
              aria-label="Выберите план"
              value={id}
              disabled={status === "starting"}
              onChange={(event) => {
                clearStartError();
                setSelected(event.target.value);
              }}
            >
              {plans.map((item, position) => (
                <option key={item.id} value={item.id}>
                  {position + 1}. {recordName(item)}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <h3>{recordName(plan)}</h3>
        )
      }
    >
      <StartWorkoutButton
        variant="highlight"
        aria-description={recordName(plan)}
        plan={{ id, version, name, date, status: "planned" }}
      >
        Начать по плану
      </StartWorkoutButton>
    </OverviewCard>
  );
}
