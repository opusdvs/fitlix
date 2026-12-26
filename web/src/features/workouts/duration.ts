export const backdatedNote = "Время заполнения дневника не учитывается.";

export function elapsedSeconds(startedAt: string, now: number) {
  return Math.max(0, Math.floor((now - Date.parse(startedAt)) / 1000));
}

export function elapsedClock(seconds: number) {
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}

export function durationLabel(seconds?: number) {
  if (seconds === undefined) return "Не указана";
  if (seconds < 60) return `${seconds} с`;
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  return [hours && `${hours} ч`, minutes && `${minutes} мин`].filter(Boolean).join(" ");
}

export function workoutInterval(startedAt: string, seconds: number) {
  // Keep the original clock time even when viewing from another time zone.
  const localStart = Date.parse(startedAt.slice(0, 19) + "Z");
  const end = new Date(localStart + (seconds % 86400) * 1000).toISOString();
  return startedAt.slice(11, 16) + "–" + end.slice(11, 16);
}
