import type { ActiveWorkout, WorkoutExercise } from "./api";
import { cardioParts, describeCardio } from "./cardio";
import { formatWorkoutDate } from "./details";
import { describeSets, setParts } from "./sets";

// Matching parts share an index, so the view can emphasise just the changed number.
export type Difference = { title: string; device: string[]; account: string[] };

function results(item: WorkoutExercise) {
  const extra = item.exercise.type === "strength" && !!item.exercise.isBodyweight;
  return item.cardio
    ? describeCardio(item.cardio)
    : describeSets(item.sets, extra) || "Нет подходов";
}

function blockSummary({ item, number }: { item: WorkoutExercise; number: number }) {
  return ["Позиция " + number + " · " + results(item)];
}

function typedResults(item: WorkoutExercise) {
  const type = item.exercise.type === "cardio" ? "Кардио" : "Силовое";
  return [item.exercise.name + " · " + type + " · " + results(item)];
}

function pairs<T extends { id: string }>(device: T[], account: T[]) {
  const index = (items: T[]) => new Map(items.map((item, i) => [item.id, { item, number: i + 1 }]));
  const left = index(device);
  const right = index(account);
  // Only rank shared IDs. Removing a set renumbers the rest without moving them.
  const common = account.filter((item) => left.has(item.id));
  let rank = 0;
  const ordered = [...device, ...account.filter((item) => !left.has(item.id))];
  return ordered.map((item) => {
    const local = left.get(item.id);
    const saved = right.get(item.id);
    const reordered =
      local && saved && common[rank].id !== item.id && local.number !== saved.number;
    if (local && saved) rank++;
    return { item, local, saved, reordered };
  });
}

function compareBlock(name: string, block: WorkoutExercise, other: WorkoutExercise) {
  const rows: Difference[] = [];
  if (block.exercise.type !== other.exercise.type || block.exercise.id !== other.exercise.id) {
    return [{ title: name, device: typedResults(block), account: typedResults(other) }];
  }
  if (block.cardio && other.cardio) {
    const a = block.cardio;
    const b = other.cardio;
    const showMark = a.completed || b.completed;
    if (
      a.completed !== b.completed ||
      a.durationMinutes !== b.durationMinutes ||
      a.distanceMeters !== b.distanceMeters
    ) {
      const distance = a.distanceMeters !== null || b.distanceMeters !== null;
      rows.push({
        title: name,
        device: cardioParts(a, distance, showMark),
        account: cardioParts(b, distance, showMark),
      });
    }
    return rows;
  }
  const extra = block.exercise.type === "strength" && !!block.exercise.isBodyweight;
  for (const { local, saved, reordered } of pairs(block.sets, other.sets)) {
    const a = local?.item;
    const b = saved?.item;
    const showMark = !!(a?.completed || b?.completed);
    if (
      a &&
      b &&
      !reordered &&
      a.completed === b.completed &&
      a.weightGrams === b.weightGrams &&
      a.reps === b.reps
    )
      continue;
    const device = a ? setParts(a, extra, showMark) : ["Нет подхода"];
    const account = b ? setParts(b, extra, showMark) : ["Нет подхода"];
    if (local && saved && local.number !== saved.number) {
      device.unshift("Подход " + local.number + " · ");
      account.unshift("Подход " + saved.number + " · ");
      rows.push({ title: name, device, account });
    } else {
      rows.push({ title: name + ", подход " + (local?.number ?? saved?.number), device, account });
    }
  }
  return rows;
}

function compareDetails(draft: ActiveWorkout, confirmed: ActiveWorkout) {
  const details: Difference[] = [];
  function detail(title: string, device: string, account: string, empty: string) {
    if (device === account) return;
    const label = (value: string) =>
      value === empty && (!device || !account) ? "«" + value + "»" : value || empty;
    details.push({ title, device: [label(device)], account: [label(account)] });
  }
  detail("Название тренировки", draft.name, confirmed.name, "Без названия");
  detail("Дата", formatWorkoutDate(draft.date), formatWorkoutDate(confirmed.date), "Не указана");
  detail("Заметки", draft.notes, confirmed.notes, "Нет заметок");
  return details;
}

export function compareWorkouts(draft: ActiveWorkout, confirmed: ActiveWorkout) {
  const accountOnly: Difference[] = [];
  const blocks = new Map<string, Difference[]>();
  const entries = pairs(draft.exercises, confirmed.exercises);
  const names = new Set<string>();
  const repeated = new Set<string>();
  for (const { item } of entries) {
    const name = item.exercise.name;
    if (names.has(name)) repeated.add(name);
    names.add(name);
  }
  for (const { item, local, saved, reordered } of entries) {
    const {
      id,
      exercise: { name },
    } = item;
    if (!local || !saved) {
      const row = {
        title: name,
        device: local ? blockSummary(local) : ["Нет упражнения"],
        account: saved ? blockSummary(saved) : ["Нет упражнения"],
      };
      if (local) blocks.set(id, [row]);
      else accountOnly.push(row);
      continue;
    }
    const shifted = local.number !== saved.number;
    const label = repeated.has(name) && !shifted ? name + " (позиция " + local.number + ")" : name;
    const rows = compareBlock(label, local.item, saved.item);
    if (repeated.has(name) && shifted) {
      for (const row of rows) {
        row.device.unshift("Позиция " + local.number + " · ");
        row.account.unshift("Позиция " + saved.number + " · ");
      }
    }
    if (reordered)
      rows.unshift({
        title: name,
        device: ["Позиция " + local.number],
        account: ["Позиция " + saved.number],
      });
    if (rows.length) blocks.set(id, rows);
  }
  return { details: compareDetails(draft, confirmed), blocks, accountOnly };
}

export type WorkoutComparison = ReturnType<typeof compareWorkouts>;
