import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { Exercise } from "../../../../features/exercises/api";
import { newExerciseBlock } from "../../../../features/workouts/blocks";
import { showAddedExercises } from "../../../../features/workouts/use-exercise-motion";
import { planDraft, planGoals } from "../../../../features/workouts/plan-draft";
import type { EditableBlock } from "../../../../features/workouts/api";
import type { Plan } from "../../../../features/workouts/plans";

export function usePlanExercises(
  form: RefObject<HTMLFormElement | null>,
  onChange: () => void,
  plan?: Pick<Plan, "exercises">,
) {
  const [items, setItems] = useState<EditableBlock[]>(() => (plan ? planDraft(plan) : []));
  const [picking, setPicking] = useState(false);
  const [focusedCardioId, setFocusedCardioId] = useState<string | null>(null);
  const added = useRef<string[] | null>(null);
  const goals = planGoals(items);

  useLayoutEffect(() => {
    if (picking) {
      window.scrollTo(0, 0);
      return;
    }
    const root = form.current;
    if (!root || !added.current) return;
    const block = root.querySelector<HTMLElement>(`[data-block="${added.current[0]}"]`);
    showAddedExercises(root, added.current);
    added.current = null;
    block?.scrollIntoView({ block: "nearest" });
    block?.querySelector<HTMLElement>("[data-add-set], input")?.focus({ preventScroll: true });
  }, [picking, form]);

  function updateItems(next: EditableBlock[]) {
    setItems(next);
    if (!next.some((block) => block.id === focusedCardioId)) setFocusedCardioId(null);
    onChange();
  }

  function add(exercises: Exercise[]) {
    const blocks = exercises.map((exercise) => newExerciseBlock(exercise));
    const first = blocks[0];
    if (!first) return;
    added.current = blocks.map((block) => block.id);
    updateItems([...items, ...blocks]);
    setFocusedCardioId(blocks.length === 1 && first.cardio && goals ? first.id : null);
    setPicking(false);
  }

  return {
    items,
    goals,
    picking,
    setPicking,
    focusedCardioId,
    expand: () => setFocusedCardioId(null),
    updateItems,
    add,
  };
}
