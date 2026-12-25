"use client";

import Link from "next/link";
import { useId } from "react";
import type { Exercise } from "./api";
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
  plan?: boolean;
  selectedIds: ReadonlySet<string>;
  toggle: (id: string) => void;
};

type ListProps = {
  items: Exercise[];
  labelledBy: string;
  selection?: Selection;
  onEdit?: (item: Exercise) => void;
};

export function ExerciseRow({
  item,
  count = 0,
  mode = "catalog",
  cardioCompleted = false,
}: {
  item: Exercise;
  count?: number;
  mode?: "catalog" | "picker" | "workout";
  cardioCompleted?: boolean;
}) {
  const { name } = item;
  const labelId = useId();
  const motion = exerciseMotion(item);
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
            tone={bodyweight || cardioCompleted ? "success" : "neutral"}
          >
            {bodyweight ? bodyweightLabel : cardioCompleted ? "Готово" : "Кардио"}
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
  return motion ? (
    <TechniqueButton
      name={name}
      motion={motion}
      className={styles.row}
      describedBy={[badgeId, groupId].filter(Boolean).join(" ") || undefined}
    >
      <span className={styles.icon}>
        <Figure pose={motion.pose(motion.preview)} />
      </span>
      {label}
      <PlayIcon />
    </TechniqueButton>
  ) : (
    <div className={styles.row}>
      <span className={styles.icon}>
        <PersonalIcon />
      </span>
      {label}
    </div>
  );
}

export function ExerciseList({ items, labelledBy, selection, onEdit }: ListProps) {
  return (
    <ul className={styles.list} aria-labelledby={labelledBy}>
      {items.map((item) => {
        const { id, name } = item;
        const selected = selection?.selectedIds.has(id);
        if (selection?.plan) {
          const count = selection.counts.get(id);
          const countId = `${labelledBy}-${id}-count`;
          return (
            <li key={id} data-selected={selected}>
              <button
                type="button"
                className={styles.choice}
                aria-label={`Выбрать упражнение «${name}»`}
                aria-pressed={selected}
                aria-describedby={count ? countId : undefined}
                onClick={() => selection.toggle(id)}
              >
                <span className={styles.label}>
                  <strong>{name}</strong>
                  {item.type === "strength" && (
                    <small>
                      {item.isBodyweight && `${bodyweightLabel} · `}
                      {muscleGroupLabels[item.muscleGroup]}
                    </small>
                  )}
                  {item.type === "cardio" && <small>Кардио</small>}
                  {item.isPersonal && <Badge className={styles.personal}>Личное</Badge>}
                  {count && <small id={countId}>В плане ×{count}</small>}
                </span>
                <span aria-hidden="true" className={styles.mark} />
              </button>
            </li>
          );
        }
        return (
          <li key={id} data-selected={selected}>
            <ExerciseRow
              item={item}
              mode={selection ? "picker" : "catalog"}
              count={selection?.counts.get(id)}
            />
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
            {item.isPersonal && onEdit && (
              <Button
                variant="secondary"
                className={styles.action}
                title="Изменить"
                aria-label={`Изменить упражнение «${name}»`}
                aria-haspopup="dialog"
                onClick={() => onEdit(item)}
              >
                <PencilIcon />
              </Button>
            )}
            {selection && (
              <Button
                variant="secondary"
                className={styles.action}
                aria-label={`Выбрать упражнение «${name}»`}
                aria-pressed={selected}
                aria-description={
                  selection.counts.has(id) ? `В тренировке ×${selection.counts.get(id)}` : undefined
                }
                onClick={() => selection.toggle(id)}
              >
                <span aria-hidden="true" className={styles.mark} />
              </Button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
