import { useId, useLayoutEffect, useRef } from "react";
import type { components } from "../../shared/api/schema";
import { Button, Checkbox } from "../../shared/ui";
import { canComplete, filled, newSet, setCompleted, type SetDraft, type SetField } from "./sets";
import { MetricInput } from "./metric-input";
import { displayValue } from "./metrics";
import { previousDate } from "./details";
import styles from "./workout-sets.module.css";

type Goal = components["schemas"]["PlanSetGoal"];

function describeSet(goal: Goal | undefined, extraWeight: boolean) {
  if (!goal || (goal.weightGrams === null && goal.reps === null)) return "—";
  const weight = displayValue("weightGrams", goal.weightGrams);
  const prefix = extraWeight && weight ? "+" : "";
  return `${prefix}${weight || "—"} × ${goal.reps ?? "—"}`;
}

type Props = {
  label: string;
  sets: SetDraft[];
  goals?: Goal[];
  previous?: Extract<components["schemas"]["PreviousWorkoutResult"], { sets: unknown }>;
  noHistoryId?: string;
  extraWeightHintId?: string;
  isActive: boolean;
  locked: boolean;
  onSetFocus: (id: string) => void;
  onBlur?: () => void;
  edit: (update: (sets: SetDraft[]) => SetDraft[], typing?: boolean) => void;
  remove: (set: SetDraft, position: number) => void;
};

export function WorkoutSets({
  label,
  sets,
  goals,
  previous,
  noHistoryId,
  extraWeightHintId,
  isActive,
  locked,
  onSetFocus,
  onBlur,
  edit,
  remove,
}: Props) {
  const group = useRef<HTMLDivElement>(null);
  const addedSet = useRef<string | null>(null);
  const headingId = useId();
  const planned = goals && new Map(goals.map((goal) => [goal.id, goal]));
  const results = previous && new Map(previous.sets.map((set) => [set.id, set]));
  const date = previous && previousDate(previous.date, "short");
  const combined = !!planned && !!results;

  // Focus the new row when it mounts, before the user can move to another field.
  useLayoutEffect(() => {
    const id = addedSet.current;
    if (!id) return;
    addedSet.current = null;
    group.current?.querySelector<HTMLInputElement>(`[data-set="${id}"] input`)?.focus();
  }, [sets]);

  function add() {
    const set = newSet();
    addedSet.current = set.id;
    edit((current) => [...current, set]);
  }

  function copySet(id: string) {
    const copy = newSet();
    edit((current) =>
      current.flatMap((set) =>
        set.id === id ? [set, { ...copy, weightGrams: set.weightGrams, reps: set.reps }] : [set],
      ),
    );
  }

  function applyPrevious(id: string) {
    const result = results?.get(id);
    if (!result) return;
    onSetFocus(id);
    edit((current) =>
      current.map((set) =>
        set.id === id ? { ...set, weightGrams: result.weightGrams, reps: result.reps } : set,
      ),
    );
  }

  function update(id: string, field: SetField, value: SetDraft[SetField]) {
    const clearReps = field === "reps" && value === null;
    if (clearReps) onSetFocus(id);
    const patch = clearReps ? { reps: null, completed: false } : { [field]: value };
    edit((current) => current.map((item) => (item.id === id ? { ...item, ...patch } : item)), true);
  }

  return (
    <div
      className={styles.sets}
      data-active={isActive}
      data-combined={combined}
      ref={group}
      role="group"
      aria-label={`Подходы ${label}`}
    >
      {sets.length > 0 && (
        <div className={styles.heading} aria-hidden="true">
          <span>№</span>
          {isActive && (
            <span id={headingId}>{combined ? null : planned ? "План" : (date ?? "Ранее")}</span>
          )}
          <span>{extraWeightHintId ? "+ кг" : "Вес, кг"}</span>
          <span>{isActive ? "Повт." : "Повторения"}</span>
          {isActive && (
            <>
              <span>Готов</span>
              <span className={styles.copyHeading}>Копия</span>
            </>
          )}
        </div>
      )}
      {sets.map((set, index) => {
        const name = `подход ${index + 1} ${label}`;
        const hintId = `${headingId}-${set.id}`;
        const target = describeSet(planned?.get(set.id), !!extraWeightHintId);
        const past = results?.get(set.id);
        const result = describeSet(past, !!extraWeightHintId);
        const history = past ? (
          <Button
            variant="secondary"
            className={styles.previous}
            disabled={locked}
            aria-label={`Подставить ${result} в ${name}`}
            onClick={() => applyPrevious(set.id)}
          >
            <span id={hintId}>{result}</span>
          </Button>
        ) : (
          <span id={hintId}>{result}</span>
        );
        return (
          <div className={styles.row} key={set.id} data-set={set.id}>
            <span className={styles.index} aria-hidden="true">
              {index + 1}
            </span>
            {isActive && (
              <span className={styles.hint}>
                {combined ? (
                  <>
                    <span id={`${hintId}-plan`}>
                      <span>План</span> <span>{target}</span>
                    </span>
                    <span>
                      <span id={`${hintId}-date`}>{date}</span> {history}
                    </span>
                  </>
                ) : planned ? (
                  <span id={hintId}>{target}</span>
                ) : (
                  history
                )}
              </span>
            )}
            {(["weightGrams", "reps"] as const).map((field) => (
              <MetricInput
                key={field}
                field={field}
                value={set[field]}
                label={name}
                hintIds={
                  combined
                    ? `${hintId}-plan ${hintId}-date ${hintId}`
                    : planned || previous
                      ? `${headingId} ${hintId}`
                      : noHistoryId
                }
                extraWeightHintId={field === "weightGrams" ? extraWeightHintId : undefined}
                completed={isActive && set.completed}
                locked={locked}
                onFocus={set.completed ? undefined : () => onSetFocus(set.id)}
                onBlur={onBlur}
                change={(value) => update(set.id, field, value)}
              />
            ))}
            {isActive && (
              <Checkbox
                aria-label={`Выполнен ${name}`}
                checked={set.completed}
                disabled={locked || (!set.completed && !canComplete(set))}
                onChange={(event) => {
                  const completed = event.target.checked;
                  edit((current) => setCompleted(current, set.id, completed));
                }}
              />
            )}
            {isActive && (
              <Button
                className={styles.copy}
                variant="secondary"
                disabled={locked}
                aria-label={`Копировать ${name}`}
                title="Копировать подход"
                onClick={() => copySet(set.id)}
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <rect x="8" y="8" width="13" height="13" rx="2" />
                  <path d="M5 16a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2" />
                </svg>
                <span>Копировать</span>
              </Button>
            )}
            <Button
              className={styles.remove}
              variant="secondary"
              disabled={locked}
              aria-label={`Удалить ${name}`}
              aria-haspopup={filled(set) ? "dialog" : undefined}
              onClick={() => remove(set, index + 1)}
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M3 6h18M9 6V3h6v3M5 6l1 13a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-13M10 10v7m4-7v7" />
              </svg>
            </Button>
          </div>
        );
      })}
      <Button
        className={styles.add}
        data-add-set=""
        variant="secondary"
        disabled={locked}
        onClick={add}
        aria-label={`Добавить подход ${label}`}
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="M3 10h14M10 3v14" />
        </svg>
        Добавить подход
      </Button>
    </div>
  );
}
