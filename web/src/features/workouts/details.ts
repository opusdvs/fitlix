import { validDate, type ActiveWorkout } from "./api";
import { workoutNameError } from "./validation";

const dateFormat = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

export function formatWorkoutDate(date: string) {
  return validDate(date) ? dateFormat.format(new Date(date)).replace(/\sг\.$/, "") : "";
}

const dayMonth = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric",
  month: "long",
  timeZone: "UTC",
});

const shortDayMonth = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

export function previousDate(date: string, month: "short" | "long") {
  return (month === "short" ? shortDayMonth : dayMonth).format(new Date(date)).replace(/\.$/, "");
}

export function recordName({ name }: { name: string }) {
  return name.trim() || "Без названия";
}

export function cancellationWarning(plan: ActiveWorkout["sourcePlan"]) {
  const warning = "Введённые результаты будут удалены.";
  if (!plan) return warning + " Восстановить их не получится.";
  return `${warning} План «${recordName(plan)}» вернётся в календарь на ${dayMonth.format(new Date(plan.date))}.`;
}

export function workoutToday(startedAt: string, now: number) {
  const offset = startedAt.endsWith("Z") ? "Z" : startedAt.slice(-6);
  // Shifting by the original offset keeps the day independent of this device's zone.
  const midnight = Date.parse("1970-01-01T00:00:00" + offset);
  return new Date(now - midnight).toISOString().slice(0, 10);
}

type Details = Pick<ActiveWorkout, "name" | "date" | "notes">;

export function fieldErrors({ name, date, notes }: Details, today?: string) {
  const errors: { name?: string; date?: string; notes?: string } = {};
  const nameError = workoutNameError(name);
  if (nameError) errors.name = nameError;
  if (!validDate(date)) errors.date = "Укажите дату тренировки.";
  else if (today && date > today) errors.date = "Выберите сегодня или прошедший день.";
  if (Array.from(notes).length > 2000)
    errors.notes = "В заметках должно быть не больше 2000 символов.";
  if (notes.includes("\0")) errors.notes = "Удалите нулевой символ из заметок.";
  return errors;
}

export function planErrors(details: Details, today: string, action: "create" | "move" = "create") {
  const errors = fieldErrors(details);
  if (!errors.date && (details.date < today || (action === "move" && details.date === today))) {
    errors.date =
      action === "move" ? "Выберите будущую дату." : "Выберите сегодня или более позднюю дату.";
  }
  return errors;
}

export function sameDetails(a: ActiveWorkout, b: ActiveWorkout) {
  return a.name === b.name && a.date === b.date && a.notes === b.notes;
}
