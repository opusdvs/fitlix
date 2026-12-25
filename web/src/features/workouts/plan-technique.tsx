"use client";

import type { ReactNode } from "react";
import { PlanExerciseIcon } from "../exercises/exercise-icon";
import { exerciseMotion } from "../exercises/motion";
import { PlayIcon, TechniqueButton } from "../exercises/technique-button";
import type { EditableBlock } from "./api";
import { describeCardioGoal } from "./cardio";
import { displayValue } from "./metrics";
import type { Plan } from "./plans";
import { setLabels } from "./sets";
import styles from "./plan-technique.module.css";

type Block = EditableBlock | Plan["exercises"][number];
const plurals = new Intl.PluralRules("ru");

function goalText(block: Block, extraWeight: boolean) {
  if ("cardio" in block && block.cardio) return describeCardioGoal(block.cardio);
  if (!("sets" in block) || !block.sets.length) return "";
  const { sets } = block;
  if (sets.length > 1) return `${sets.length} ${setLabels(sets.length).label}`;
  const { weightGrams, reps } = sets[0];
  const parts = [];
  if (typeof weightGrams === "number") {
    parts.push(`${extraWeight ? "+" : ""}${displayValue("weightGrams", weightGrams)} кг`);
  }
  if (typeof reps === "number") {
    const form = plurals.select(reps);
    parts.push(
      `${reps} ${form === "one" ? "повторение" : form === "few" ? "повторения" : "повторений"}`,
    );
  }
  return parts.join(" · ");
}

export function PlanTechnique({ block, children }: { block: Block; children?: ReactNode }) {
  const exercise = "exercise" in block ? block.exercise : block;
  const motion = exerciseMotion(exercise);
  const icon = <PlanExerciseIcon name={exercise.name} motion={motion} />;
  if (!motion) {
    return children ? (
      <div className={styles.row}>
        {icon}
        {children}
      </div>
    ) : (
      icon
    );
  }
  const category =
    "cardio" in block && block.cardio ? "Кардио" : exercise.isBodyweight ? "Свой вес" : "Силовое";
  return (
    <TechniqueButton
      className={children ? styles.row : styles.compact}
      name={exercise.name}
      motion={motion}
      plan={{ category, goal: goalText(block, !!exercise.isBodyweight) }}
    >
      {icon}
      {children}
      <span className={styles.play}>
        <PlayIcon />
      </span>
    </TechniqueButton>
  );
}
