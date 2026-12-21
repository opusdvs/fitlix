import type { nextAction } from "./actions";
import type { WorkoutExercise } from "./api";
import { countSets } from "./sets";

const ordinals = ["с первого", "со второго", "с третьего", "с четвёртого", "с пятого"];
const plurals = new Intl.PluralRules("ru");

function completedSets(count: number) {
  const form = plurals.select(count);
  if (form === "one") return `${count === 1 ? "Один" : count} подход уже записан.`;
  if (form === "few") {
    const number = ["Два", "Три", "Четыре"][count - 2] ?? count;
    return `${number} подхода уже записаны.`;
  }
  return `Выполнено ${count} подходов.`;
}

export function recoveryHint(blocks: WorkoutExercise[], action: ReturnType<typeof nextAction>) {
  const { completed, total } = countSets(blocks);
  if (!action) {
    const cardio = blocks.some((block) => block.cardio);
    if (total && cardio) return "Все подходы и кардиоупражнения отмечены.";
    if (total) return "Все подходы отмечены.";
    if (cardio) return "Все кардиоупражнения отмечены.";
    return "Черновик восстановлен. Можно продолжить запись.";
  }

  const { blockIndex } = action;
  const name = blocks[blockIndex].exercise.name;
  const repeated = blocks.some((block, i) => i !== blockIndex && block.exercise.name === name);
  const exercise = repeated ? `«${name}» (позиция ${blockIndex + 1})` : `«${name}»`;
  if (action.setId === null) return `Продолжайте с упражнения ${exercise}.`;

  const { number } = action;
  if (!completed && blocks.length === 1 && number === 1) return "Начните с первого подхода.";
  const target =
    blocks.length > 1
      ? `с подхода ${number} в упражнении ${exercise}`
      : (ordinals[number - 1] ?? `с подхода ${number}`);
  return `${completed ? completedSets(completed) + " " : ""}Продолжайте ${target}.`;
}
