"use client";

import Link from "next/link";
import { useId, type ReactNode } from "react";
import type { CatalogData, Exercise } from "./api";
import { Badge, Button, PencilIcon } from "../../shared/ui";
import { historyHref } from "./history";
import { exerciseMotion } from "./motion";
import { Figure } from "./motion/figure";
import { PersonalIcon } from "./exercise-icon";
import { TechniqueButton, PlayIcon } from "./technique-button";
import { muscleGroupLabels } from "./muscle-groups";
import styles from "./exercise-list.module.css";

const bodyweightLabel = "Свой вес";

type Selection = {
  counts: ReadonlyMap<string, number>;
  mode: "plan" | "replace" | "add";
  selectedIds: ReadonlySet<string>;
  toggle: (id: string) => void;
};

type ListProps = {
  items: Exercise[];
  labelledBy: string;
  savingFavorite: string | null;
  favoriteError: string | null;
  onFavorite: (item: Exercise) => void;
  selection?: Selection;
  onEdit?: (item: Exercise) => void;
};

export function ExerciseRow({
  item,
  count = 0,
  mode = "catalog",
  completed = false,
  labelOnly = false,
  renderLabel,
  summaryId,
  onEdit,
  saving = false,
}: {
  item: Exercise;
  count?: number;
  mode?: "catalog" | "picker" | "workout";
  completed?: boolean;
  labelOnly?: boolean;
  renderLabel?: (label: ReactNode) => ReactNode;
  summaryId?: string;
  onEdit?: (item: Exercise) => void;
  saving?: boolean;
}) {
  const { name } = item;
  const labelId = useId();
  const groupId = item.type === "strength" ? labelId : undefined;
  const bodyweight = item.type === "strength" && item.isBodyweight;
  const badgeId =
    mode === "workout" && (bodyweight || item.type === "cardio") ? `${labelId}-badge` : undefined;
  const label = (
    <span className={styles.label}>
      <span className={styles.title}>
        <strong>{name}</strong>
        {badgeId && (
          <Badge
            id={badgeId}
            className={styles.tag}
            tone={bodyweight || completed ? "success" : "neutral"}
          >
            {bodyweight ? bodyweightLabel : completed ? "Готово" : "Кардио"}
          </Badge>
        )}
      </span>
      {mode === "picker" && item.type === "cardio" && <small>Кардио</small>}
      {count > 0 && <small>В тренировке ×{count}</small>}
      {item.isPersonal && <Badge className={styles.personal}>Личное</Badge>}
      {item.type === "strength" && (
        <small id={groupId}>
          {bodyweight && mode !== "workout" && `${bodyweightLabel} · `}
          {muscleGroupLabels[item.muscleGroup]}
        </small>
      )}
    </span>
  );
  if (labelOnly) return label;
  if (item.isPersonal && onEdit) {
    return (
      <button
        type="button"
        className={styles.row}
        aria-label={`Изменить упражнение «${name}»`}
        aria-haspopup="dialog"
        disabled={saving}
        onClick={() => onEdit(item)}
      >
        <span className={styles.icon}>
          <PersonalIcon />
        </span>
        {label}
        <PencilIcon />
      </button>
    );
  }
  const motion = exerciseMotion(item);
  const describedBy = [badgeId, groupId].filter(Boolean).join(" ") || undefined;
  const preview = motion ? <Figure pose={motion.pose(motion.preview)} /> : <PersonalIcon />;
  if (mode === "workout") {
    return (
      <div className={styles.workout} data-completed={completed}>
        {motion ? (
          <TechniqueButton
            name={name}
            motion={motion}
            className={styles.icon}
            describedBy={summaryId ?? describedBy}
          >
            {preview}
          </TechniqueButton>
        ) : (
          <span className={styles.icon}>{preview}</span>
        )}
        {renderLabel ? renderLabel(label) : label}
      </div>
    );
  }
  return motion ? (
    <TechniqueButton name={name} motion={motion} className={styles.row} describedBy={describedBy}>
      <span className={styles.icon}>{preview}</span>
      {label}
      <PlayIcon />
    </TechniqueButton>
  ) : (
    <div className={styles.row}>
      <span className={styles.icon}>{preview}</span>
      {label}
    </div>
  );
}

const lastPerformed = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

function ExerciseChoice({
  item,
  selection,
  date,
}: {
  item: Exercise;
  selection: Selection;
  date?: string;
}) {
  const id = useId();
  const count = selection.counts.get(item.id);
  const countId = count ? `${id}-count` : undefined;
  const dateId = date ? `${id}-date` : undefined;
  const motion = exerciseMotion(item);
  return (
    <button
      type="button"
      className={styles.choice}
      aria-label={`Выбрать ${date ? "из недавних" : "упражнение"} «${item.name}»`}
      aria-pressed={selection.selectedIds.has(item.id)}
      aria-describedby={[dateId, countId].filter(Boolean).join(" ") || undefined}
      onClick={() => selection.toggle(item.id)}
    >
      <span className={styles.icon} aria-hidden="true">
        {motion ? <Figure pose={motion.pose(motion.preview)} /> : <PersonalIcon />}
      </span>
      <span className={styles.label}>
        <ExerciseRow item={item} mode="picker" labelOnly />
        {count && (
          <small id={countId}>
            {selection.mode === "plan" ? "В плане" : "В тренировке"} ×{count}
          </small>
        )}
      </span>
      {date && (
        <time dateTime={date} id={dateId}>
          {lastPerformed.format(new Date(date)).replace(/\.$/, "")}
        </time>
      )}
      <span aria-hidden="true" className={styles.mark} />
    </button>
  );
}

export function RecentExercises({
  recent,
  byId,
  selection,
}: {
  recent: CatalogData["recent"];
  byId: ReadonlyMap<string, Exercise>;
  selection: Selection;
}) {
  const heading = useId();
  return (
    <section className={styles.recent}>
      <h2 id={heading}>
        Недавние <Badge aria-hidden="true">{recent.length}</Badge>
      </h2>
      <ul className={styles.list} aria-labelledby={heading}>
        {recent.map(({ exerciseId: id, date }) => {
          const item = byId.get(id);
          if (!item) return null;
          return (
            <li key={id} data-selected={selection.selectedIds.has(id)}>
              <ExerciseChoice item={item} selection={selection} date={date} />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function ExerciseList({
  items,
  labelledBy,
  selection,
  onEdit,
  savingFavorite,
  favoriteError,
  onFavorite,
}: ListProps) {
  return (
    <ul className={styles.list} aria-labelledby={labelledBy}>
      {items.map((item) => {
        const { id, name } = item;
        const selected = selection?.selectedIds.has(id);
        const count = selection?.counts.get(id);
        return (
          <li key={id} data-selected={selected}>
            <div className={styles.entry}>
              {selection && selection.mode !== "add" ? (
                <ExerciseChoice item={item} selection={selection} />
              ) : (
                <ExerciseRow
                  item={item}
                  mode={selection ? "picker" : "catalog"}
                  count={count}
                  onEdit={onEdit}
                  saving={savingFavorite === id}
                />
              )}
              {!selection && (
                <Link
                  href={historyHref(id)}
                  className={styles.history}
                  prefetch={false}
                  aria-label={`История упражнения «${name}»`}
                >
                  История
                </Link>
              )}
              {selection?.mode === "add" && (
                <Button
                  variant="secondary"
                  className={styles.action}
                  aria-label={`Выбрать упражнение «${name}»`}
                  aria-pressed={selected}
                  aria-description={
                    selection.counts.has(id)
                      ? `В тренировке ×${selection.counts.get(id)}`
                      : undefined
                  }
                  onClick={() => selection.toggle(id)}
                >
                  <span aria-hidden="true" className={styles.mark} />
                </Button>
              )}
              <button
                type="button"
                className={styles.favorite}
                aria-label={`Избранное: ${name}`}
                aria-pressed={!!item.isFavorite}
                title={item.isFavorite ? "Убрать из избранного" : "Добавить в избранное"}
                disabled={savingFavorite !== null}
                aria-busy={savingFavorite === id}
                onClick={() => onFavorite(item)}
              >
                <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    d="M12 2.9l2.97 6.02 6.63.96-4.8 4.68 1.13 6.54L12 18l-5.93 3.1 1.13-6.54-4.8-4.68 6.63-.96Z"
                    fill={item.isFavorite ? "currentColor" : "none"}
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
            </div>
            {favoriteError === id && (
              <p role="alert" className={styles.error}>
                Не удалось сохранить отметку. Нажмите на звёздочку ещё раз.
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}
