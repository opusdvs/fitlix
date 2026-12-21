import type { WorkoutExercise } from "./api";
import type { CardioField } from "./cardio";
import { canComplete, filled, type SetDraft, type SetField } from "./sets";

export type ResultTarget = { blockId: string; setId: string | null };
type Action = { blockId: string; blockIndex: number } & (
  | { setId: string; number: number; field: SetField | null }
  | { setId: null; field: CardioField | null }
);

function entryField(set: SetDraft): SetField | null {
  if (canComplete(set)) return null;
  return !filled(set) || typeof set.weightGrams === "string" ? "weightGrams" : "reps";
}

export function nextAction(
  blocks: Pick<WorkoutExercise, "id" | "sets" | "cardio">[],
  lastEdit: ResultTarget | null,
): Action | null {
  let first: Action | null = null;
  for (const [blockIndex, { id, sets, cardio }] of blocks.entries()) {
    const selected = id === lastEdit?.blockId;
    if (first && !selected) continue;
    if (cardio && !cardio.completed) {
      const field =
        typeof cardio.durationMinutes !== "number"
          ? "durationMinutes"
          : typeof cardio.distanceMeters === "string"
            ? "distanceMeters"
            : null;
      const action: Action = { blockId: id, blockIndex, setId: null, field };
      if (selected || !lastEdit) return action;
      first = action;
    }
    for (const [index, set] of sets.entries()) {
      if (set.completed) continue;
      const action = {
        blockId: id,
        blockIndex,
        setId: set.id,
        number: index + 1,
        field: entryField(set),
      };
      if (!lastEdit || (selected && set.id === lastEdit.setId)) return action;
      first ??= action;
    }
  }
  return first;
}
