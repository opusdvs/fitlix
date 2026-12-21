"use client";

import { Badge } from "../../shared/ui";
import type { EditableBlock } from "./api";
import { describeCardioGoal } from "./cardio";
import { setLabels } from "./sets";
import { blockActions } from "./blocks";
import { Blocks } from "./workout-list";
import styles from "./workout-list.module.css";

function title({ exercise }: EditableBlock) {
  const badge =
    exercise.type === "cardio" ? "Кардио" : exercise.isBodyweight ? "Свой вес" : "Силовое";
  return (
    <div className={styles.planTitle}>
      <h2>{exercise.name}</h2>
      <Badge>{badge}</Badge>
    </div>
  );
}

export function planBlockSummary({ cardio, sets }: EditableBlock) {
  if (!cardio) return `${sets.length} ${setLabels(sets.length).label}`;
  return describeCardioGoal(cardio) || "Кардио";
}

export function PlanBlocks({
  items,
  onChange,
  locked,
  focusedCardioId,
  onExpand,
}: {
  items: EditableBlock[];
  onChange: (items: EditableBlock[]) => void;
  locked: boolean;
  focusedCardioId: string | null;
  onExpand: () => void;
}) {
  const actions = blockActions<EditableBlock>((update) => onChange(update(items)));
  return (
    <div className={styles.workout}>
      <Blocks
        workout={{ items, locked, ...actions }}
        title={title}
        plan={{ focusedCardioId, onExpand, summary: planBlockSummary }}
      />
    </div>
  );
}
