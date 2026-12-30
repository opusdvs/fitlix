"use client";

import {
  createContext,
  useCallback,
  useContext,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { Button, Checkbox, TextField } from "../../shared/ui";
import type { ExerciseFilter } from "./filter-exercises";
import { muscleGroupLabels, muscleGroups } from "./muscle-groups";
import styles from "./exercise-catalog.module.css";

export const exerciseSections = [
  { type: "strength", title: "Силовые" },
  { type: "cardio", title: "Кардио" },
] as const;
const types = [{ type: "all", title: "Все" }, ...exerciseSections] as const;

function changeType(filter: ExerciseFilter, type: ExerciseFilter["type"]): ExerciseFilter {
  const { personalOnly, favoritesOnly } = filter;
  return { type, personalOnly, favoritesOnly };
}

function appliedConditions(filter: ExerciseFilter) {
  const { type, personalOnly, favoritesOnly } = filter;
  const conditions: { label: string; without: ExerciseFilter }[] = [];
  const section = exerciseSections.find((section) => section.type === type);
  if (section) {
    conditions.push({ label: section.title, without: changeType(filter, "all") });
  }
  if (type === "strength" && filter.muscleGroup) {
    conditions.push({
      label: muscleGroupLabels[filter.muscleGroup],
      without: changeType(filter, type),
    });
  }
  if (personalOnly) {
    conditions.push({ label: "Только мои", without: { ...filter, personalOnly: false } });
  }
  if (favoritesOnly) {
    conditions.push({ label: "Избранное", without: { ...filter, favoritesOnly: false } });
  }
  return conditions;
}

function useFilters() {
  const search = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const attachSearch = useCallback((input: HTMLInputElement | null) => {
    search.current = input;
    // Keep text entered into the server-rendered field before hydration.
    if (input?.value) setQuery(input.value);
  }, []);
  const [filter, setFilter] = useState<ExerciseFilter>({ type: "all" });
  const [adding, startAdding] = useTransition();

  function reset(name = "") {
    setQuery(name);
    setFilter({ type: "all" });
    search.current?.focus();
  }

  return { query, setQuery, filter, setFilter, search, attachSearch, reset, adding, startAdding };
}

const FiltersContext = createContext<ReturnType<typeof useFilters> | null>(null);

export function useExerciseFilters() {
  const filters = useContext(FiltersContext);
  if (!filters) throw new Error("Missing exercise filters provider");
  return filters;
}

export function ExerciseFilters({
  children,
  hidden = false,
}: {
  children: ReactNode;
  hidden?: boolean;
}) {
  const filters = useFilters();
  const [open, setOpen] = useState(false);
  if (hidden) return children;
  const { query, setQuery, filter, setFilter, search, attachSearch, reset, adding } = filters;
  const applied = appliedConditions(filter);
  const count = applied.length;
  return (
    <div className={styles.catalog}>
      <div className={styles.filters} inert={adding}>
        <TextField
          ref={attachSearch}
          className={styles.search}
          type="search"
          aria-label="Поиск по названию"
          placeholder="Поиск"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <Button
          className={styles.filterButton}
          variant="secondary"
          data-active={count > 0}
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
        >
          Фильтры <span>{count}</span>
        </Button>
        {open && <FilterSheet filter={filter} onApply={setFilter} onClose={() => setOpen(false)} />}
        <div className={styles.types} role="radiogroup" aria-label="Тип упражнения">
          {types.map(({ type, title }) => (
            <label key={type}>
              <input
                type="radio"
                name="exercise-type"
                value={type}
                checked={filter.type === type}
                onChange={() => setFilter(changeType(filter, type))}
              />
              {title}
            </label>
          ))}
        </div>
        <div className={styles.conditions}>
          {filter.type !== "cardio" && (
            <select
              aria-label="Группа мышц"
              value={filter.type === "strength" ? (filter.muscleGroup ?? "") : ""}
              onChange={(event) => {
                const muscleGroup = muscleGroups.find((group) => group === event.target.value);
                setFilter({ ...filter, type: "strength", muscleGroup });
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
          <FilterChecks filter={filter} onChange={setFilter} />
        </div>
        {(query !== "" || count > 0) && (
          <div className={styles.applied} role="group" aria-label="Применённые условия">
            {applied.map(({ label, without }) => (
              <Button
                key={label}
                variant="secondary"
                aria-label={`Снять фильтр «${label}»`}
                onClick={(event) => {
                  setFilter(without);
                  if (event.detail === 0) search.current?.focus();
                }}
              >
                {label}
                <span aria-hidden="true">×</span>
              </Button>
            ))}
            <Button className={styles.reset} variant="secondary" onClick={() => reset()}>
              Сбросить
            </Button>
          </div>
        )}
      </div>
      <FiltersContext value={filters}>{children}</FiltersContext>
    </div>
  );
}

function FilterChecks({
  filter,
  onChange,
}: {
  filter: ExerciseFilter;
  onChange: (value: ExerciseFilter) => void;
}) {
  const personalId = useId();
  const favoritesId = useId();
  const { personalOnly = false, favoritesOnly = false } = filter;
  return (
    <>
      <label htmlFor={personalId}>
        <Checkbox
          id={personalId}
          checked={personalOnly}
          onChange={(event) => onChange({ ...filter, personalOnly: event.target.checked })}
        />
        Только мои
      </label>
      <label htmlFor={favoritesId}>
        <Checkbox
          id={favoritesId}
          checked={favoritesOnly}
          onChange={(event) => onChange({ ...filter, favoritesOnly: event.target.checked })}
        />
        Избранное
      </label>
    </>
  );
}

function FilterSheet({
  filter,
  onApply,
  onClose,
}: {
  filter: ExerciseFilter;
  onApply: (value: ExerciseFilter) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(filter);
  const selected = draft.type === "strength" ? draft.muscleGroup : undefined;
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      className={styles.sheet}
      aria-label="Фильтры"
      onClose={onClose}
      closedby="any"
    >
      <div className={styles.sheetHeader}>
        <strong>Фильтры</strong>
        <Button variant="secondary" onClick={() => dialog.current?.close()}>
          Отмена
        </Button>
      </div>
      {draft.type !== "cardio" && (
        <div className={styles.groups} role="radiogroup" aria-label="Группа мышц">
          <strong>Группа мышц</strong>
          {[undefined, ...muscleGroups].map((group) => (
            <label key={group ?? "all"}>
              <input
                type="radio"
                name="muscle-group"
                value={group ?? ""}
                checked={selected === group}
                onChange={() => setDraft({ ...draft, type: "strength", muscleGroup: group })}
              />
              {group ? muscleGroupLabels[group] : "Все группы"}
            </label>
          ))}
        </div>
      )}
      <div className={styles.checks}>
        <FilterChecks filter={draft} onChange={setDraft} />
      </div>
      <Button
        onClick={() => {
          onApply(draft);
          dialog.current?.close();
        }}
      >
        Применить
      </Button>
    </dialog>
  );
}
