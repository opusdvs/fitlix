"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Exercise } from "./api";
import { ExerciseDialog, DeleteExerciseDialog } from "./exercise-dialog";
import { Button, EmptyState, TextField } from "../../shared/ui";
import { ExerciseList, type ManagementAction, type Selection } from "./exercise-list";
import { filterExercises, type ExerciseFilter } from "./filter-exercises";
import { muscleGroupLabels, muscleGroups } from "./muscle-groups";
import styles from "./exercise-catalog.module.css";

const sections = [
  { type: "strength", title: "Силовые" },
  { type: "cardio", title: "Кардио" },
] as const;
const types = [{ type: "all", title: "Все" }, ...sections] as const;

type Props = { items: Exercise[]; csrfToken: string } & (
  | { selection: Selection; onUpdate?: never; onDelete?: never }
  | { selection?: never; onUpdate: (item: Exercise) => void; onDelete: (id: string) => void }
);

export function ExerciseCatalog({ items, csrfToken, selection, onUpdate, onDelete }: Props) {
  const router = useRouter();
  const [action, setAction] = useState<ManagementAction | { kind: "create" } | null>(null);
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
  const search = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ExerciseFilter>({ type: "all" });
  const results = filterExercises(catalog, query, filter);

  function confirm(item: Exercise) {
    setAction(null);
    if (selection) {
      selection.add(item);
      return;
    }
    setChanges((current) => new Map(current).set(item.id, item));
    if (action?.kind === "edit") onUpdate(item);
    if (action?.kind !== "edit" || !filterExercises([item], query, filter).length) {
      setFilter({ type: "all" });
      setQuery(item.name);
      search.current?.focus();
    }
    router.refresh();
  }

  function remove(id: string) {
    setChanges((current) => new Map(current).set(id, null));
    onDelete?.(id);
    search.current?.focus();
    router.refresh();
  }

  function reset() {
    setQuery("");
    setFilter({ type: "all" });
    search.current?.focus();
  }

  return (
    <>
      {catalog.length > 0 && (
        <div className={styles.filters}>
          <TextField
            ref={search}
            className={styles.search}
            type="search"
            aria-label="Поиск по названию"
            placeholder="Поиск по названию"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <div className={styles.types} role="radiogroup" aria-label="Тип упражнения">
            {types.map(({ type, title }) => (
              <label key={type}>
                <input
                  type="radio"
                  name="exercise-type"
                  value={type}
                  checked={filter.type === type}
                  onChange={() => setFilter({ type })}
                />
                {title}
              </label>
            ))}
          </div>
          <div className={styles.actions}>
            {filter.type !== "cardio" && (
              <select
                aria-label="Группа мышц"
                value={filter.type === "strength" ? (filter.muscleGroup ?? "") : ""}
                onChange={(event) => {
                  const muscleGroup = muscleGroups.find((group) => group === event.target.value);
                  setFilter({ type: "strength", muscleGroup });
                }}
              >
                <option value="">Все группы</option>
                {muscleGroups.map((group) => (
                  <option key={group} value={group}>
                    {muscleGroupLabels[group]}
                  </option>
                ))}
              </select>
            )}
            {(query !== "" || filter.type !== "all") && (
              <Button variant="secondary" onClick={reset}>
                Сбросить
              </Button>
            )}
          </div>
          <span className={styles.status} role="status">
            Найдено {results.length} из {catalog.length}
          </span>
        </div>
      )}
      <Button
        variant="secondary"
        aria-haspopup="dialog"
        onClick={() => setAction({ kind: "create" })}
      >
        Создать упражнение
      </Button>
      {action?.kind === "delete" && (
        <DeleteExerciseDialog
          item={action.item}
          csrfToken={csrfToken}
          onDelete={remove}
          onClose={() => setAction(null)}
        />
      )}
      {(action?.kind === "create" || action?.kind === "edit") && (
        <ExerciseDialog
          item={action.kind === "edit" ? action.item : undefined}
          query={query}
          filter={filter}
          csrfToken={csrfToken}
          selection={selection}
          onConfirm={confirm}
          onMissing={remove}
          onClose={() => setAction(null)}
        />
      )}
      {catalog.length === 0 ? (
        <EmptyState
          title="Каталог пока пуст"
          description="Здесь появятся силовые и кардиоупражнения для ваших тренировок."
        />
      ) : (
        results.length === 0 && (
          <EmptyState
            title="Ничего не найдено"
            description="Измените запрос, сбросьте фильтры или создайте своё упражнение."
          />
        )
      )}
      {sections.map(({ type, title }) => {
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
              selection={selection}
              onManage={selection ? undefined : setAction}
            />
          </section>
        );
      })}
    </>
  );
}
