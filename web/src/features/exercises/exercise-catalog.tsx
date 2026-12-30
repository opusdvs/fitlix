"use client";

import { useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { useSession } from "../auth/session-sync";
import { setExerciseFavorite, type CatalogData, type Exercise } from "./api";
import { ExerciseDialog } from "./exercise-dialog";
import { Button, ButtonLink, EmptyState, PlusIcon } from "../../shared/ui";
import { ExerciseList, RecentExercises } from "./exercise-list";
import { filterExercises } from "./filter-exercises";
import { exerciseSections, useExerciseFilters } from "./exercise-filters";
import styles from "./exercise-catalog.module.css";

// The catalog and picker headers sit outside the results grid.
const noSubscription = () => () => {};
const createSlot = () => document.getElementById("catalog-create");
const serverSlot = () => null;

type MultiSelection = {
  counts: ReadonlyMap<string, number>;
  add: (items: Exercise[]) => void;
  workoutName: string;
  workoutDate: ReactNode;
} & ({ workoutHref: string; closePlan?: never } | { closePlan: () => void; workoutHref?: never });

type Selection =
  | MultiSelection
  | {
      counts: ReadonlyMap<string, number>;
      workoutHref: string;
      closePlan?: never;
      current: Exercise;
      position: number;
      total: number;
      replace: (item: Exercise) => void;
      renderReplacement: (props: {
        choice?: string;
        pending: boolean;
        onReplace: () => void;
      }) => ReactNode;
    };

type Props = { data: CatalogData; csrfToken: string } & (
  | { selection: Selection; onUpdate?: never; onArchive?: never }
  | { selection?: never; onUpdate: (item: Exercise) => void; onArchive: (id: string) => void }
);

export function ExerciseCatalog({ data, csrfToken, selection, onUpdate, onArchive }: Props) {
  const { exercises: items, recent } = data;
  const router = useRouter();
  const { endSession, checkSession } = useSession();
  const [savingFavorite, setSavingFavorite] = useState<string | null>(null);
  const [favoriteError, setFavoriteError] = useState<string | null>(null);
  const slot = useSyncExternalStore(noSubscription, createSlot, serverSlot);
  const plan = !!selection?.closePlan;
  const replacing = selection && "replace" in selection;
  const [action, setAction] = useState<
    { kind: "edit"; item: Exercise } | { kind: "create" } | null
  >(null);
  const [changes, setChanges] = useState(new Map<string, Exercise | null>());
  // Local writes bridge the time until a new server catalog arrives. Another
  // device may already have changed the same exercise in the meantime.
  const [previousItems, setPreviousItems] = useState(items);
  if (previousItems !== items) {
    setPreviousItems(items);
    if (changes.size) setChanges(new Map());
  }
  const byId = new Map(items.map((item) => [item.id, item]));
  let catalog = items;
  if (changes.size) {
    for (const [id, item] of changes) {
      if (item) byId.set(id, item);
      else byId.delete(id);
    }
    catalog = [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, "ru"));
  }
  const replacingFavorite = replacing && byId.get(selection.current.id)?.isFavorite;
  if (replacing) catalog = catalog.filter((item) => item.id !== selection.current.id);
  const { query, filter, reset, search, adding, startAdding } = useExerciseFilters();
  const results = filterExercises(catalog, query, filter);
  const resetAction = useRef<HTMLButtonElement>(null);
  const picking = !!selection;
  useLayoutEffect(() => {
    // Keep the action clear of the fixed selection panel without moving the search while typing.
    if (picking && document.activeElement !== search.current) {
      resetAction.current?.scrollIntoView({ block: "nearest" });
    }
  }, [filter, picking, results.length, search]);
  const showRecent =
    selection &&
    !replacing &&
    !query.trim() &&
    filter.type === "all" &&
    !filter.personalOnly &&
    !filter.favoritesOnly;
  const emptyFavorites =
    filter.favoritesOnly &&
    !filter.personalOnly &&
    filter.type === "all" &&
    !query.trim() &&
    !results.length;
  const [selectedIds, setSelectedIds] = useState(new Set<string>());
  // Resolve against the full catalog, including choices hidden by the current filters.
  const selected = Array.from(selectedIds).flatMap((id) => byId.get(id) ?? []);

  async function toggleFavorite(item: Exercise) {
    if (savingFavorite) return;
    setSavingFavorite(item.id);
    setFavoriteError(null);
    const isFavorite = !item.isFavorite;
    const result = await setExerciseFavorite(item.id, isFavorite, csrfToken);
    setSavingFavorite(null);
    if (result === "unauthorized") return endSession();
    if (result === "forbidden") checkSession();
    if (result !== "saved") {
      setFavoriteError(item.id);
      return;
    }
    setChanges((current) => new Map(current).set(item.id, { ...item, isFavorite }));
    if (!plan) router.refresh();
  }

  function toggle(id: string) {
    setSelectedIds((ids) => {
      if (replacing) return new Set(ids.has(id) ? [] : [id]);
      const next = new Set(ids);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  function add(items: Exercise[]) {
    if (!selection || replacing || adding || !items.length) return;
    startAdding(() => selection.add(items));
  }

  function confirm(item: Exercise) {
    setAction(null);
    if (selection && !selected.length) return add([item]);
    setChanges((current) => new Map(current).set(item.id, item));
    if (selection) {
      setSelectedIds((ids) => new Set(ids).add(item.id));
      reset(item.name);
      return;
    }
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
      className={styles.create}
      data-picker={!!selection}
      hidden={!slot}
      disabled={!slot || adding}
      aria-haspopup="dialog"
      onClick={() => setAction({ kind: "create" })}
    >
      <PlusIcon />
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
      {!replacing && (slot ? createPortal(create, slot) : !selection && create)}
      {action && (
        <ExerciseDialog
          item={action.kind === "edit" ? action.item : undefined}
          query={query}
          filter={filter}
          csrfToken={csrfToken}
          counts={selection?.counts}
          plan={plan}
          selecting={selected.length > 0}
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
      ) : emptyFavorites ? (
        <EmptyState
          className={styles.noMatches}
          title={replacingFavorite ? "В избранном нет других упражнений" : "В избранном пока пусто"}
          description={
            replacingFavorite
              ? "Выберите замену из полного каталога."
              : "Нажмите на звёздочку рядом с упражнением, чтобы добавить его в избранное."
          }
          action={
            <Button ref={resetAction} onClick={() => reset()}>
              Показать все упражнения
            </Button>
          }
        />
      ) : (
        results.length === 0 && (
          <EmptyState
            className={styles.noMatches}
            title="Ничего не найдено"
            description={
              filter.type === "cardio" &&
              !filter.personalOnly &&
              !filter.favoritesOnly &&
              query.trim()
                ? `В кардио нет упражнений по запросу «${query.trim()}».`
                : "Измените запрос или сбросьте фильтры."
            }
            action={
              <Button ref={resetAction} variant="secondary" onClick={() => reset()}>
                Сбросить фильтры
              </Button>
            }
          />
        )
      )}
      {showRecent && recent.length > 0 && (
        <RecentExercises
          recent={recent}
          byId={byId}
          selection={{ counts: selection.counts, selectedIds, toggle, mode: plan ? "plan" : "add" }}
        />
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
              savingFavorite={savingFavorite}
              favoriteError={favoriteError}
              onFavorite={toggleFavorite}
              selection={
                selection && {
                  counts: selection.counts,
                  selectedIds,
                  toggle,
                  mode: replacing ? "replace" : plan ? "plan" : "add",
                }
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
      <aside className={styles.picker} aria-label={plan ? "План тренировки" : "Запись тренировки"}>
        {replacing ? (
          <>
            <div className={styles.current}>
              <span>
                Упражнение {selection.position} из {selection.total}
              </span>
              <strong>{selection.current.name}</strong>
            </div>
            <div className={styles.card}>
              {selection.renderReplacement({
                choice: selected[0]?.name,
                pending: adding,
                onReplace: () => {
                  const choice = selected[0];
                  if (choice && !adding) startAdding(() => selection.replace(choice));
                },
              })}
            </div>
          </>
        ) : (
          <div className={styles.card}>
            <div className={styles.details}>
              <div className={styles.date}>
                {selection.workoutDate}
                <span>
                  {selection.workoutDate && " / "}
                  {plan ? "План" : "Запись"}
                </span>
              </div>
              <h2>{selection.workoutName}</h2>
            </div>
            <div className={styles.summary}>
              <strong aria-live="polite">Выбрано {selected.length}</strong>
              {!!selected.length && <span className={styles.order}>В порядке выбора</span>}
            </div>
            {selected.length ? (
              <ol className={styles.chosen} aria-label="Выбранные упражнения">
                {selected.map(({ id, name }, index) => (
                  <li key={id}>
                    <button
                      type="button"
                      aria-label={`Убрать «${name}» из выбора`}
                      disabled={adding}
                      onClick={() => toggle(id)}
                    >
                      <span aria-hidden="true">{index + 1}</span>
                      <span className={styles.name}>{name}</span>
                      <span aria-hidden="true">×</span>
                    </button>
                  </li>
                ))}
              </ol>
            ) : (
              <p className={styles.hint}>
                Отметьте упражнения в каталоге. Они появятся в конце списка в порядке выбора.
              </p>
            )}
            <Button
              className={styles.confirm}
              variant="highlight"
              disabled={adding || !selected.length}
              onClick={() => add(selected)}
            >
              {plan ? "Добавить в план" : "Добавить в тренировку"}
            </Button>
          </div>
        )}
        {selection.closePlan ? (
          <Button
            className={styles.back}
            variant="secondary"
            disabled={adding}
            onClick={selection.closePlan}
          >
            Вернуться к плану
          </Button>
        ) : (
          <ButtonLink
            className={styles.back}
            variant="secondary"
            inert={adding}
            href={selection.workoutHref}
          >
            Вернуться к записи
          </ButtonLink>
        )}
      </aside>
    </>
  );
}
