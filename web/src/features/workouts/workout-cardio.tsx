import { useId } from "react";
import type { components } from "../../shared/api/schema";
import { Button } from "../../shared/ui";
import { describeCardioGoal, validCardio, type CardioDraft } from "./cardio";
import { MetricInput } from "./metric-input";
import { previousDate } from "./details";
import styles from "./workout-cardio.module.css";

type Props = {
  name: string;
  label: string;
  cardio: CardioDraft;
  goal?: components["schemas"]["PlanCardioGoal"];
  previous?: Extract<components["schemas"]["PreviousWorkoutResult"], { cardio: unknown }>;
  noHistoryId?: string;
  showCompletion: boolean;
  locked: boolean;
  onFocus: () => void;
  onBlur?: () => void;
  edit: (update: (current: CardioDraft) => CardioDraft, typing?: boolean) => void;
};

export function WorkoutCardio({
  name,
  label,
  cardio,
  goal,
  previous,
  noHistoryId,
  showCompletion,
  locked,
  onFocus,
  onBlur,
  edit,
}: Props) {
  const goalId = useId();
  const previousId = useId();
  const target = goal && describeCardioGoal(goal);
  return (
    <div className={styles.cardio} role="group" aria-label={`Кардио ${label}`}>
      {target && (
        <span className={styles.goal} id={goalId}>
          План · {target}
        </span>
      )}
      {previous && (
        <span className={styles.goal} id={previousId}>
          {previousDate(previous.date, "long")} · {describeCardioGoal(previous.cardio)}
        </span>
      )}
      {(["durationMinutes", "distanceMeters"] as const).map((field) => (
        <MetricInput
          key={field}
          field={field}
          label={label}
          hintIds={[target && goalId, previous && previousId, noHistoryId]
            .filter(Boolean)
            .join(" ")}
          value={cardio[field]}
          locked={locked}
          onFocus={cardio.completed ? undefined : onFocus}
          onBlur={onBlur}
          change={(value) => {
            const clearTime = field === "durationMinutes" && value === null;
            if (clearTime) onFocus();
            edit(
              (current) => ({
                ...current,
                [field]: value,
                completed: !clearTime && current.completed,
              }),
              !(clearTime && cardio.completed),
            );
          }}
        />
      ))}
      {showCompletion && (
        <Button
          className={styles.done}
          variant="secondary"
          aria-label={
            cardio.completed
              ? `Снять отметку выполнения ${label}`
              : `Отметить «${name}» выполненным`
          }
          aria-description={cardio.completed ? undefined : label}
          disabled={
            locked ||
            (!cardio.completed && (cardio.durationMinutes === null || !validCardio(cardio)))
          }
          onClick={() => {
            onFocus();
            edit((current) => ({ ...current, completed: !current.completed }));
          }}
        >
          {cardio.completed ? (
            <>
              <span aria-hidden="true">✓</span>
              {name === "Бег" ? "Бег выполнен" : "Выполнено"}
            </>
          ) : (
            "Отметить выполненным"
          )}
        </Button>
      )}
    </div>
  );
}
