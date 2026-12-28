import type { Exercise } from "../exercises/api";
import type { EditableBlock, WorkoutExercise } from "./api";
import { cardioMetrics, emptyCardio, hasCardioData, validCardio, type CardioDraft } from "./cardio";
import { displayValue } from "./metrics";
import { filled, newSet, setLabels, validSets, type SetDraft } from "./sets";
import { repetitionUnit } from "./summary-changes";

export function isExerciseCompleted({ sets, cardio }: EditableBlock) {
  return cardio ? cardio.completed : sets.length > 0 && sets.every((set) => set.completed);
}

export function completedMetrics(block: EditableBlock): string[] | null {
  if (!isExerciseCompleted(block)) return null;
  const { exercise, sets, cardio } = block;
  if (cardio) return validCardio(cardio) ? cardioMetrics(cardio) : null;
  if (!validSets(sets)) return null;
  const parts = [`${sets.length} ${setLabels(sets.length).label}`];
  const weights = sets.flatMap(({ weightGrams }) => (weightGrams === null ? [] : [weightGrams]));
  if (weights.length) {
    const unweighted = exercise.isBodyweight && weights.length < sets.length;
    const min = displayValue("weightGrams", unweighted ? 0 : Math.min(...weights));
    const max = displayValue("weightGrams", Math.max(...weights));
    const weight = min === max ? min : `${min}–${max}`;
    parts.push(`${exercise.isBodyweight ? "+" : ""}${weight} кг`);
  }
  const reps = sets.reduce((sum, set) => sum + (set.reps ?? 0), 0);
  parts.push(`${reps} ${repetitionUnit(reps)}`);
  return parts;
}

export function hasResults(block: EditableBlock) {
  return block.sets.some(filled) || hasCardioData(block.cardio);
}

export function newExerciseBlock(exercise: Exercise, { repeat = false } = {}): WorkoutExercise {
  return {
    id: crypto.randomUUID(),
    exercise,
    sets: repeat && exercise.type === "strength" ? Array.from({ length: 3 }, newSet) : [],
    ...(exercise.type === "cardio" && { cardio: { ...emptyCardio } }),
  };
}

export function blockActions<T extends EditableBlock = WorkoutExercise>(
  edit: (update: (items: T[]) => T[], typing?: boolean) => void,
) {
  function editSets(id: string, update: (sets: SetDraft[]) => SetDraft[], typing = false) {
    edit(
      (items) =>
        items.map((block) =>
          block.id === id && block.exercise.type === "strength"
            ? { ...block, sets: update(block.sets) }
            : block,
        ),
      typing,
    );
  }

  function editCardio(id: string, update: (result: CardioDraft) => CardioDraft, typing = false) {
    edit(
      (items) =>
        items.map((block) =>
          block.id === id && block.cardio ? { ...block, cardio: update(block.cardio) } : block,
        ),
      typing,
    );
  }

  function remove(id: string) {
    edit((current) => current.filter((block) => block.id !== id));
  }

  function move(id: string, position: number) {
    edit((current) => {
      const from = current.findIndex((block) => block.id === id);
      if (from < 0 || position < 0 || position >= current.length || from === position)
        return current;
      const moved = current.slice();
      moved.splice(from, 1);
      moved.splice(position, 0, current[from]);
      return moved;
    });
  }

  return { move, remove, editSets, editCardio };
}
