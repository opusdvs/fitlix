"use client";

import { useId, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { Button, ButtonLink, EmptyState } from "../../shared/ui";
import { ExerciseRow } from "../exercises/exercise-list";
import { exerciseMotion } from "../exercises/motion";
import { PlayIcon, TechniqueButton } from "../exercises/technique-button";
import { PlanTechnique } from "./plan-technique";
import type { ActiveWorkout, EditableBlock, WorkoutExercise } from "./api";
import { completedMetrics, hasResults, type blockActions } from "./blocks";
import { useWorkout, type useWorkoutList } from "./workout";
import { WorkoutSets } from "./workout-sets";
import type { ResultTarget } from "./actions";
import { describeCardio, hasCardioData } from "./cardio";
import type { WorkoutComparison } from "./compare-workouts";
import { ComparisonCards, ConflictNotice } from "./workout-conflict";
import { WorkoutCardio } from "./workout-cardio";
import { ExerciseNote } from "./exercise-note";
import { describeSets, filled, type SetDraft } from "./sets";
import { useReorder } from "./use-reorder";
import { showAddedExercises, useExerciseMotion } from "./use-exercise-motion";
import styles from "./workout-list.module.css";

export function WorkoutList({
  list,
  recoveryHint,
  comparison,
  catalogHref,
  startAction,
  emptyAction,
  onResultFocus,
}: {
  list: ReturnType<typeof useWorkoutList>;
  recoveryHint?: string;
  comparison?: WorkoutComparison;
  catalogHref: string;
  startAction?: ReactNode;
  emptyAction?: ReactNode;
  onResultFocus: (target: ResultTarget) => void;
}) {
  const { items, pendingSelection, resolveSelection } = list;
  const { addedBlockRef, editor, folded, toggleExercise } = useWorkout();
  // The initial server render is confirmed too. A local addition needs its first save
  // before the absence of a previous result is meaningful.
  const confirmed = editor.confirmed ?? list.active;
  const confirmedRepeatIds =
    confirmed?.sourceWorkout && new Set(confirmed.exercises.map((block) => block.id));
  return (
    <section className={styles.workout} data-conflict={!!comparison}>
      {comparison && (
        <>
          <ConflictNotice />
          <ComparisonCards rows={comparison.details} />
        </>
      )}
      {recoveryHint && (
        <div className={styles.hint} role="status">
          <span>Тренировка восстановлена</span>
          <p>{recoveryHint}</p>
        </div>
      )}
      {pendingSelection.length > 0 && (
        <div className={styles.merge}>
          <h2>Тренировка уже начата</h2>
          <p>Вы выбрали упражнения в этой вкладке. Добавить их в конец активной тренировки?</p>
          <ol>
            {pendingSelection.map(({ id, exercise, sets, cardio }) => (
              <li key={id}>
                {exercise.name}
                {sets.length > 0 && <p>{describeSets(sets)}</p>}
                {cardio && hasCardioData(cardio) && <p>{describeCardio(cardio)}</p>}
              </li>
            ))}
          </ol>
          <Button onClick={() => resolveSelection(true)}>Добавить в конец</Button>
          <Button variant="secondary" onClick={() => resolveSelection(false)}>
            Оставить как есть
          </Button>
        </div>
      )}
      {!items.length && !comparison ? (
        <EmptyState
          title="Пока нет упражнений"
          description={
            startAction
              ? "Начните тренировку или сначала выберите упражнения из каталога."
              : "Выберите упражнения из каталога или создайте своё."
          }
          action={
            <>
              {startAction}
              <ButtonLink href={catalogHref} variant={startAction ? "secondary" : "primary"}>
                Открыть каталог
              </ButtonLink>
              {emptyAction}
            </>
          }
        />
      ) : (
        <>
          {startAction && (
            <p>
              До начала тренировки упражнения и показатели хранятся в этой вкладке. После
              перезагрузки страницы они исчезнут.
            </p>
          )}
          {!!items.length && (
            <Blocks
              workout={list}
              title={({ exercise, cardio }, toggle) =>
                toggle ? (
                  <CompletedExercise exercise={exercise} {...toggle} />
                ) : (
                  <div className={styles.exercise}>
                    <ExerciseRow
                      item={exercise}
                      mode="workout"
                      cardioCompleted={cardio?.completed}
                    />
                  </div>
                )
              }
              recording={{
                workoutId: list.active?.id,
                catalogHref,
                folded,
                toggleExercise,
                markSet: list.markSet,
                rememberRemoval: list.rememberRemoval,
                planGoals: list.active?.planGoals,
                previousResults: list.active?.previousResults,
                confirmedRepeatIds,
                addedBlockRef,
                onResultFocus,
                onBlur: editor.flush,
                differences: comparison?.blocks,
              }}
            />
          )}
          {comparison && <ComparisonCards rows={comparison.accountOnly} />}
        </>
      )}
    </section>
  );
}

type Recording = Pick<ReturnType<typeof useWorkout>, "folded" | "toggleExercise"> & {
  workoutId?: string;
  catalogHref: string;
  markSet: ReturnType<typeof useWorkoutList>["markSet"];
  rememberRemoval: ReturnType<typeof useWorkoutList>["rememberRemoval"];
  planGoals?: ActiveWorkout["planGoals"];
  previousResults?: ActiveWorkout["previousResults"];
  confirmedRepeatIds?: Set<string>;
  addedBlockRef: RefObject<string[] | null>;
  differences?: WorkoutComparison["blocks"];
  onResultFocus: (target: ResultTarget) => void;
  onBlur: () => void;
};

type Plan = {
  focusedCardioId: string | null;
  onExpand: () => void;
  summary: (block: EditableBlock) => ReactNode;
};

type ExerciseToggle = {
  label: string;
  result: string[];
  collapsed: boolean;
  onToggle: () => void;
};

type BlockProps<T extends EditableBlock> = {
  title: (block: T, toggle?: ExerciseToggle) => ReactNode;
  workout: ReturnType<typeof blockActions> & { items: T[]; locked: boolean };
} & ({ recording: Recording; plan?: never } | { plan: Plan; recording?: never });

function CompletedExercise({
  exercise,
  label,
  result,
  collapsed,
  onToggle,
}: ExerciseToggle & { exercise: WorkoutExercise["exercise"] }) {
  const motion = exerciseMotion(exercise);
  const resultId = useId();
  return (
    <>
      <button
        type="button"
        className={styles.toggle}
        aria-label={`${collapsed ? "Раскрыть" : "Свернуть"} упражнение ${label}`}
        aria-describedby={collapsed ? resultId : undefined}
        aria-expanded={!collapsed}
        onClick={onToggle}
      >
        {collapsed ? (
          <span className={styles.result}>
            <strong>{exercise.name}</strong>
            <span id={resultId}>
              {result.map((metric, index) => (
                <span key={metric}>
                  {index > 0 && " · "}
                  <span className={styles.metric}>{metric}</span>
                </span>
              ))}
            </span>
          </span>
        ) : (
          <ExerciseRow item={exercise} mode="workout" cardioCompleted labelOnly />
        )}
      </button>
      {!collapsed && motion && (
        <TechniqueButton name={exercise.name} motion={motion} className={styles.technique}>
          <PlayIcon />
          <span>Техника</span>
        </TechniqueButton>
      )}
    </>
  );
}

export function Blocks<T extends EditableBlock>({
  workout,
  recording,
  plan,
  title,
}: BlockProps<T>) {
  const { items, remove, move, editSets, editCardio, locked } = workout;
  const { addedBlockRef, differences, onResultFocus, confirmedRepeatIds } = recording ?? {};
  const repeat = !!confirmedRepeatIds;
  const goals = recording?.planGoals && new Map(recording.planGoals.map((goal) => [goal.id, goal]));
  const history = new Map(recording?.previousResults?.map((result) => [result.blockId, result]));
  const source = plan ? "плана" : "тренировки";
  const [expanded, setExpanded] = useState<string | null>(null);
  const [removal, setRemoval] = useState<Removal | null>(null);
  const [message, setMessage] = useState("");
  const { list, preview, handle } = useReorder(reorder);
  const capture = useExerciseMotion(list);

  // Wait for route navigation and the action bar's layout before scrolling.
  useLayoutEffect(() => {
    if (!addedBlockRef) return;
    const added = addedBlockRef.current;
    if (!added || !list.current) return;
    const [id] = added;
    showAddedExercises(list.current, added);
    const frame = requestAnimationFrame(() => {
      if (repeat) {
        const block = items.find((item) => item.id === id);
        if (block) onResultFocus?.({ blockId: id, setId: block.sets[0]?.id ?? null });
      }
      list.current?.querySelector(`[data-block="${id}"]`)?.scrollIntoView({ block: "nearest" });
      addedBlockRef.current = null;
    });
    return () => cancelAnimationFrame(frame);
  }, [addedBlockRef, items, list, onResultFocus, repeat]);

  function requestRemoval(block: EditableBlock, set?: SetDraft, position?: number) {
    const name = `«${block.exercise.name}»`;
    const perform = () => {
      recording?.rememberRemoval(block.id, set?.id);
      if (set) {
        editSets(block.id, (sets) => sets.filter((row) => row.id !== set.id));
        setMessage(`Удалён подход ${position} ${name}`);
        requestAnimationFrame(() => {
          list.current
            ?.querySelector<HTMLButtonElement>(`[data-block="${block.id}"] [data-add-set]`)
            ?.focus();
        });
      } else {
        capture("remove", block.id);
        remove(block.id);
        setMessage(`Убрано упражнение ${name}`);
      }
    };
    if (set ? !filled(set) : !hasResults(block)) return perform();
    setRemoval({
      title: set ? `Удалить подход ${position}?` : "Убрать упражнение?",
      description: set
        ? plan
          ? `Цель этого подхода в упражнении ${name} будет удалена.`
          : `Результат этого подхода в упражнении ${name} будет удалён.`
        : block.cardio
          ? `Упражнение ${name} и его показатели в этом блоке будут удалены из ${source}.`
          : `Упражнение ${name} и все подходы в этом блоке будут удалены из ${source}.`,
      perform,
    });
  }

  function reorder(id: string, to: number) {
    const block = items.find((item) => item.id === id);
    if (!block || locked || to < 0 || to >= items.length) return;
    capture("move", id);
    move(id, to);
    setMessage(`${block.exercise.name}. Позиция ${to + 1} из ${items.length}`);
  }

  function focusHandle(to: number) {
    requestAnimationFrame(() => {
      const handle = list.current?.children[to]?.querySelector<HTMLButtonElement>("[data-handle]");
      handle?.focus({ preventScroll: true });
      handle?.scrollIntoView({ block: "nearest" });
    });
  }

  return (
    <>
      <ol className={styles.list} aria-label="Упражнения" data-plan={!!plan} ref={list}>
        {items.map((block, index) => {
          const { id, exercise, sets, cardio } = block;
          const saved = goals?.get(id);
          const goal = saved?.exerciseId === exercise.id ? saved : undefined;
          const previous = history.get(id);
          const awaitingFirstResult =
            repeat && !previous && !cardio?.completed && !sets.some((set) => set.completed);
          const noHistoryId =
            awaitingFirstResult && confirmedRepeatIds.has(id) ? `no-history-${id}` : undefined;
          const extraWeightHintId =
            exercise.type === "strength" && exercise.isBodyweight && sets.length > 0
              ? `extra-weight-${id}`
              : undefined;
          const open = expanded === id;
          const dragging = preview?.from === index;
          const drop =
            preview?.to === index && !dragging
              ? preview.from > index
                ? "before"
                : "after"
              : undefined;
          const label = `«${exercise.name}», позиция ${index + 1}`;
          const result = recording?.workoutId && !differences ? completedMetrics(block) : null;
          const foldedResult = result !== null && !!recording?.folded.has(id);
          const collapsedPlan = plan?.focusedCardioId && id !== plan.focusedCardioId;
          const collapsed = collapsedPlan || foldedResult;
          return (
            <li key={id} data-drop={drop} data-block={id}>
              <div
                className={styles.block}
                data-moving={dragging}
                style={dragging ? { transform: `translateY(${preview.shift}px)` } : undefined}
              >
                <div className={styles.card} data-folded={foldedResult}>
                  <div className={styles.row}>
                    {!foldedResult && items.length > 1 && (
                      <button
                        type="button"
                        className={styles.handle}
                        data-handle=""
                        aria-label={`Изменить порядок ${label}`}
                        aria-expanded={open}
                        disabled={locked}
                        title="Перетащите или нажмите для перемещения"
                        {...handle(id, index, () => setExpanded(open ? null : id))}
                        onKeyDown={(event) => {
                          if (event.key === "Escape") setExpanded(null);
                          if (preview || (event.key !== "ArrowUp" && event.key !== "ArrowDown"))
                            return;
                          event.preventDefault();
                          reorder(id, index + (event.key === "ArrowUp" ? -1 : 1));
                        }}
                      >
                        <svg
                          width="20"
                          height="24"
                          viewBox="0 0 20 24"
                          fill="currentColor"
                          aria-hidden="true"
                        >
                          <circle cx="7" cy="5" r="2" />
                          <circle cx="13" cy="5" r="2" />
                          <circle cx="7" cy="12" r="2" />
                          <circle cx="13" cy="12" r="2" />
                          <circle cx="7" cy="19" r="2" />
                          <circle cx="13" cy="19" r="2" />
                        </svg>
                      </button>
                    )}
                    {plan && <PlanTechnique block={block} />}
                    {collapsedPlan ? (
                      <button
                        type="button"
                        className={styles.summary}
                        disabled={locked}
                        aria-expanded="false"
                        title={`Раскрыть упражнения. Позиция ${index + 1} из ${items.length}`}
                        onClick={() => {
                          plan.onExpand();
                          focusHandle(index);
                        }}
                      >
                        <span>{exercise.name}</span>
                        <span>{plan.summary(block)}</span>
                      </button>
                    ) : (
                      title(
                        block,
                        result === null
                          ? undefined
                          : {
                              label,
                              result,
                              collapsed: foldedResult,
                              onToggle: () => {
                                setExpanded(null);
                                recording?.toggleExercise(id);
                              },
                            },
                      )
                    )}
                    {recording?.workoutId && !differences && !foldedResult && !locked && (
                      <ButtonLink
                        className={styles.replace}
                        variant="secondary"
                        aria-label={`Заменить упражнение ${label}`}
                        prefetch={false}
                        href={`${recording.catalogHref}&workout=${recording.workoutId}&replace=${encodeURIComponent(id)}`}
                      >
                        Заменить
                      </ButtonLink>
                    )}
                    {!foldedResult && (
                      <Button
                        variant="secondary"
                        className={styles.remove}
                        disabled={locked}
                        aria-label={`Убрать из ${source} «${exercise.name}»`}
                        aria-description={`Позиция ${index + 1} из ${items.length}`}
                        aria-haspopup={hasResults(block) ? "dialog" : undefined}
                        onClick={() => requestRemoval(block)}
                      >
                        <svg
                          width="22"
                          height="22"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          aria-hidden="true"
                        >
                          <path d="M6 6l12 12M6 18L18 6" />
                        </svg>
                      </Button>
                    )}
                  </div>
                  {open && items.length > 1 && (
                    <div className={styles.controls}>
                      <Button
                        variant="secondary"
                        disabled={locked || index === 0}
                        onClick={() => reorder(id, index - 1)}
                      >
                        Вверх
                      </Button>
                      <Button
                        variant="secondary"
                        disabled={locked || index === items.length - 1}
                        onClick={() => reorder(id, index + 1)}
                      >
                        Вниз
                      </Button>
                    </div>
                  )}
                  {recording?.workoutId && !differences && !collapsed && (
                    <ExerciseNote key={exercise.id} exercise={exercise} locked={locked} />
                  )}
                  {!collapsed && cardio && (
                    <WorkoutCardio
                      name={exercise.name}
                      label={label}
                      cardio={cardio}
                      goal={goal && "cardio" in goal ? goal.cardio : undefined}
                      previous={previous && "cardio" in previous ? previous : undefined}
                      noHistoryId={noHistoryId}
                      showCompletion={!!recording?.workoutId && (cardio.completed || !!differences)}
                      locked={locked}
                      onFocus={() => onResultFocus?.({ blockId: id, setId: null })}
                      onBlur={recording?.onBlur}
                      edit={(update, typing) => editCardio(id, update, typing)}
                    />
                  )}
                  {!collapsed && exercise.type === "strength" && (
                    <WorkoutSets
                      label={label}
                      sets={sets}
                      goals={goal && "sets" in goal ? goal.sets : undefined}
                      previous={previous && "sets" in previous ? previous : undefined}
                      noHistoryId={noHistoryId}
                      extraWeightHintId={extraWeightHintId}
                      mark={
                        recording?.workoutId
                          ? (setId, done) => recording.markSet(id, setId, done)
                          : undefined
                      }
                      onSetFocus={(setId) => onResultFocus?.({ blockId: id, setId })}
                      onBlur={recording?.onBlur}
                      locked={locked}
                      edit={(update, typing) => editSets(id, update, typing)}
                      remove={(set, position) => requestRemoval(block, set, position)}
                    />
                  )}
                </div>
                {awaitingFirstResult && (
                  <div
                    className={styles.noHistory}
                    id={noHistoryId}
                    role="note"
                    aria-hidden={!noHistoryId}
                  >
                    {noHistoryId && "Нет данных для сравнения"}
                  </div>
                )}
                {!collapsed && extraWeightHintId && (
                  <div className={styles.hint} role="note">
                    <span>Дополнительный вес</span>
                    <p id={extraWeightHintId}>
                      {plan
                        ? "Если занимаетесь без отягощения, оставьте поле пустым."
                        : "Если занимаетесь без отягощения, оставьте 0 кг."}
                    </p>
                  </div>
                )}
                {differences && <ComparisonCards rows={differences.get(id) ?? []} />}
              </div>
            </li>
          );
        })}
      </ol>
      {removal && <ConfirmRemoval removal={removal} close={() => setRemoval(null)} />}
      <span className={styles.announcement} aria-live="polite">
        {message}
      </span>
    </>
  );
}

type Removal = {
  title: string;
  description: string;
  perform: () => void;
};

function ConfirmRemoval({ removal, close }: { removal: Removal; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-labelledby="remove-title"
      aria-describedby="remove-description"
      onClose={close}
    >
      <h2 id="remove-title">{removal.title}</h2>
      <p id="remove-description">{removal.description}</p>
      <Button variant="secondary" onClick={() => dialog.current?.close()}>
        Отмена
      </Button>
      <Button
        className={styles.confirm}
        onClick={() => {
          dialog.current?.close();
          removal.perform();
        }}
      >
        Удалить
      </Button>
    </dialog>
  );
}
