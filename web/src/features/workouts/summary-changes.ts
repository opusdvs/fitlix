import { displayValue } from "./metrics";
import { exerciseLabels, type SummaryExercise } from "./summary";

type Strength = Extract<SummaryExercise, { sets: unknown }>;
type Cardio = Extract<SummaryExercise, { cardio: unknown }>;
const plural = new Intl.PluralRules("ru");
const ordinals = ["первом", "втором", "третьем", "четвёртом", "пятом"];

function setRange(first: number, last: number) {
  const start = ordinals[first - 1];
  const preposition = first === 2 ? "во" : "в";
  if (first === last) return start ? `${preposition} ${start} подходе` : `в подходе ${first}`;
  if (last === first + 1 && ordinals[last - 1])
    return `${preposition} ${start} и ${ordinals[last - 1]} подходах`;
  return `в подходах ${first}–${last}`;
}

function minutes(value: number) {
  const form = plural.select(value);
  return value + " " + (form === "one" ? "минуту" : form === "few" ? "минуты" : "минут");
}

export function repetitionUnit(reps: number) {
  const form = plural.select(reps);
  return form === "one" ? "повтор" : form === "few" ? "повтора" : "повторов";
}

function setChange(where: string, extra: boolean, weight: number | null, reps: number) {
  const count = `${Math.abs(reps)} ${repetitionUnit(reps)}`;
  const repetitions = `вы сделали на ${count} ${reps > 0 ? "больше" : "меньше"}`;
  if (weight === null) return `${where} ${repetitions}`;
  if (weight === 0) {
    const same = extra ? "при том же дополнительном весе" : "при том же весе";
    return `${same} ${where} ${repetitions}`;
  }
  const label = extra ? "дополнительный вес" : "вес";
  const kg = displayValue("weightGrams", Math.abs(weight));
  const change = `${where} ${label} ${weight > 0 ? "вырос" : "снизился"} на ${kg} кг`;
  if (!reps) return change;
  return change + (Math.sign(reps) === Math.sign(weight) ? " и " : ", а ") + repetitions;
}

function strengthChanges(item: Strength) {
  const sets = item.comparison?.sets ?? [];
  const changes: string[] = [];
  for (let i = 0; i < sets.length && changes.length < 2; i++) {
    const { previous, repsDelta: reps, weightGramsDelta: weight } = sets[i];
    if (!reps && !weight) continue;
    while (
      sets[i + 1]?.previous.number === sets[i].previous.number + 1 &&
      sets[i + 1].repsDelta === reps &&
      sets[i + 1].weightGramsDelta === weight
    ) {
      i++;
    }
    const where = setRange(previous.number, sets[i].previous.number);
    changes.push(setChange(where, item.isBodyweight, weight, reps));
  }
  return changes;
}

function cardioChanges(item: Cardio) {
  if (!item.comparison) return [];
  const { durationMinutesDelta: time, distanceMetersDelta: meters } = item.comparison.cardio;
  const duration = time
    ? `время ${time > 0 ? "увеличилось" : "сократилось"} на ${minutes(Math.abs(time))}`
    : "";
  if (!meters) return duration ? [duration] : [];

  const delta = Math.abs(meters);
  const distance = delta < 1000 ? delta + " м" : displayValue("distanceMeters", delta) + " км";
  if (time) {
    const change = `дистанция ${meters > 0 ? "выросла" : "сократилась"} на ${distance}`;
    return [duration + ", а " + change];
  }
  const period = `за ${minutes(item.cardio.durationMinutes)}`;
  if (item.name === "Бег" && meters > 0) return [`${period} пробежали на ${distance} дальше`];
  return [`${period} вы преодолели на ${distance} ${meters > 0 ? "больше" : "меньше"}`];
}

export function describeChanges(exercises: SummaryExercise[]) {
  if (!exercises.some((item) => item.comparison)) return null;
  const changes = exercises.flatMap((item, index) => {
    const cardio = "cardio" in item;
    const phrases = cardio ? cardioChanges(item) : strengthChanges(item);
    return phrases.map((text) => ({ index, cardio, text }));
  });
  if (!changes.length) return "Сопоставимые показатели не изменились.";

  const other = changes.find((change) => change.cardio !== changes[0].cardio);
  const examples = other ? [changes[0], other] : changes.slice(0, 2);
  const labels = exerciseLabels(exercises);
  const cardioCount = exercises.filter((item) => "cardio" in item).length;
  return examples
    .map(({ index, cardio, text }) => {
      const count = cardio ? cardioCount : exercises.length - cardioCount;
      if (count > 1) return `«${labels[index]}» — ${text}.`;
      return text[0].toUpperCase() + text.slice(1) + ".";
    })
    .join(" ");
}
