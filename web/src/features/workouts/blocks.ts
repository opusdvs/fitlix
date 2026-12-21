import type { Exercise } from "../exercises/api";
import type { EditableBlock, WorkoutExercise } from "./api";
import { emptyCardio, type CardioDraft } from "./cardio";
import { newSet, type SetDraft } from "./sets";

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
