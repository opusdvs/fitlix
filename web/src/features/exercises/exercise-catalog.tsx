"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { Exercise } from "./api";
import { ExerciseDialog } from "./exercise-dialog";
import { Button, ButtonLink, EmptyState } from "../../shared/ui";
import { ExerciseList } from "./exercise-list";
import { filterExercises } from "./filter-exercises";
import { exerciseSections, useExerciseFilters } from "./exercise-filters";
import styles from "./exercise-catalog.module.css";

type Selection = {
  counts: ReadonlyMap<string, number>;
  add: (item: Exercise) => void;
  workoutName: string;
  workoutDate: ReactNode;
} & ({ workoutHref: string; closePlan?: never } | { closePlan: () => void; workoutHref?: never });

type Props = { items: Exercise[]; csrfToken: string } & (
  | { selection: Selection; onUpdate?: never; onArchive?: never }
  | { selection?: never; onUpdate: (item: Exercise) => void; onArchive: (id: string) => void }
);

export function ExerciseCatalog({ items, csrfToken, selection, onUpdate, onArchive }: Props) {
  const router = useRouter();
  const plan = !!selection?.closePlan;
  const [action, setAction] = useState<
    { kind: "edit"; item: Exercise } | { kind: "create" } | null
  >(null);
  const [changes, setChanges] = useState(new Map<string, Exercise | null>());
  // Reflect confirmed writes immediately, even while the server page refreshes.
  let catalog = items;
  if (changes.size) {
    const byId = new Map(items.map((item) => [item.id, item]));
    for (const [id, item] of changes) {
      if (item) byId.set(id, item);
      else byId.delete(id);
    }
    catalog = [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, "ru"));
  }
  const { query, filter, reset, search, adding, startAdding } = useExerciseFilters();
  const results = filterExercises(catalog, query, filter);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = results.find((item) => item.id === selectedId);
  // Clearing a filter must not restore a choice the user can no longer see.
  if (selectedId !== null && !selected) setSelectedId(null);

  function confirm(item: Exercise) {
    setAction(null);
    if (selection) {
      if (adding) return;
      startAdding(() => selection.add(item));
      return;
    }
    setChanges((current) => new Map(current).set(item.id, item));
    if (action?.kind === "edit") onUpdate(item);
    if (action?.kind !== "edit" || !filterExercises([item], query, filter).length) {
      reset(item.name);
    }
    router.refresh();
  }

  function remove(id: string) {
    setChanges((current) => new Map(current).set(id, null));
    onArchive?.(id);
    search.current?.focus();
    router.refresh();
  }

  const create = (
    <Button
      variant="secondary"
      disabled={adding}
      aria-haspopup="dialog"
      onClick={() => setAction({ kind: "create" })}
    >
      Создать упражнение
    </Button>
  );
  const content = (
    <>
      {catalog.length > 0 && (
        <span className={styles.status} role="status">
          Найдено {results.length} из {catalog.length}
        </span>
      )}
      {!selection && create}
      {action && (
        <ExerciseDialog
          item={action.kind === "edit" ? action.item : undefined}
          query={query}
          filter={filter}
          csrfToken={csrfToken}
          counts={selection?.counts}
          onConfirm={confirm}
          onRemoveFromCatalog={remove}
          onClose={() => setAction(null)}
        />
      )}
      {catalog.length === 0 ? (
        <div className={styles.empty}>
          <EmptyState
            title="Каталог пока пуст"
            description="Здесь появятся силовые и кардиоупражнения для ваших тренировок."
          />
        </div>
      ) : (
        results.length === 0 && (
          <EmptyState
            title="Ничего не найдено"
            description={
              plan
                ? "Измените запрос или сбросьте фильтры."
                : "Измените запрос, сбросьте фильтры или создайте своё упражнение."
            }
          />
        )
      )}
      {exerciseSections.map(({ type, title }) => {
        const group = results.filter((item) => item.type === type);
        if (group.length === 0) return null;
        const headingId = `exercises-${type}`;
        return (
          <section key={type}>
            <h2 id={headingId} className={styles.heading}>
              {title}
            </h2>
            <ExerciseList
              items={group}
              labelledBy={headingId}
              selection={
                selection && { counts: selection.counts, selectedId, select: setSelectedId, plan }
              }
              onEdit={selection ? undefined : (item) => setAction({ kind: "edit", item })}
            />
          </section>
        );
      })}
    </>
  );
  if (!selection) return content;

  return (
    <>
      <div className={styles.results} inert={adding}>
        {content}
      </div>
      <aside
        className={styles.picker}
        aria-label={plan ? "План тренировки" : "Запись тренировки"}
        data-plan={plan}
        data-selected={!!selected}
      >
        <div className={styles.card}>
          <div className={styles.details}>
            <div className={styles.date}>
              {selection.workoutDate && <>{selection.workoutDate} / </>}
              {plan ? "План" : "Запись"}
            </div>
            <h2>{selection.workoutName}</h2>
            <p aria-live="polite">
              {selected
                ? `Выбрано «${selected.name}»`
                : plan
                  ? "Выберите упражнение для плана."
                  : "Выберите упражнение, чтобы добавить его в тренировку."}
            </p>
          </div>
          {selected ? (
            <Button
              className={styles.confirm}
              variant="highlight"
              disabled={adding}
              onClick={() => confirm(selected)}
            >
              {plan ? "Добавить в план" : "Добавить в тренировку"}
            </Button>
          ) : selection.closePlan ? (
            <Button className={styles.confirm} variant="highlight" disabled>
              Добавить в план
            </Button>
          ) : (
            <ButtonLink className={styles.back} variant="secondary" href={selection.workoutHref}>
              Вернуться к записи
            </ButtonLink>
          )}
        </div>
        {selection.closePlan ? (
          <Button className={styles.returnPlan} variant="secondary" onClick={selection.closePlan}>
            Вернуться к плану
          </Button>
        ) : (
          create
        )}
      </aside>
    </>
  );
}
