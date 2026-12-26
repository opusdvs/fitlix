"use client";

import {
  createContext,
  useContext,
  useId,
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

function useFilters() {
  const search = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ExerciseFilter>({ type: "all" });
  const [adding, startAdding] = useTransition();

  function reset(name = "") {
    setQuery(name);
    setFilter({ type: "all" });
    search.current?.focus();
  }

  return { query, setQuery, filter, setFilter, search, reset, adding, startAdding };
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
  const personalId = useId();
  const favoritesId = useId();
  const filters = useFilters();
  if (hidden) return children;
  const { query, setQuery, filter, setFilter, search, reset, adding } = filters;
  const { personalOnly = false, favoritesOnly = false } = filter;
  return (
    <div className={styles.catalog}>
      <div className={styles.filters} inert={adding}>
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
                onChange={() => setFilter({ type, personalOnly, favoritesOnly })}
              />
              {title}
            </label>
          ))}
        </div>
        {filter.type !== "cardio" && (
          <select
            aria-label="Группа мышц"
            value={filter.type === "strength" ? (filter.muscleGroup ?? "") : ""}
            onChange={(event) => {
              const muscleGroup = muscleGroups.find((group) => group === event.target.value);
              setFilter({ type: "strength", muscleGroup, personalOnly, favoritesOnly });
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
        <div className={styles.actions}>
          <label htmlFor={personalId}>
            <Checkbox
              id={personalId}
              checked={personalOnly}
              onChange={(event) => setFilter({ ...filter, personalOnly: event.target.checked })}
            />
            Только мои
          </label>
          <label htmlFor={favoritesId}>
            <Checkbox
              id={favoritesId}
              checked={favoritesOnly}
              onChange={(event) => setFilter({ ...filter, favoritesOnly: event.target.checked })}
            />
            Избранное
          </label>
          {(query !== "" || filter.type !== "all" || personalOnly || favoritesOnly) && (
            <Button variant="secondary" onClick={() => reset()}>
              Сбросить
            </Button>
          )}
        </div>
      </div>
      <FiltersContext value={filters}>{children}</FiltersContext>
    </div>
  );
}
