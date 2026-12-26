type RestTarget = { workoutId: string; blockId: string; setId: string };
export type Rest = RestTarget & {
  endsAt: number;
  duration: number;
  pausedAt?: number;
  finished?: boolean;
};

export function afterSetMark(
  current: Rest | null,
  target: RestTarget,
  wasCompleted: boolean,
  completed: boolean,
  seconds: number | null,
  now: number,
): Rest | null {
  if (wasCompleted === completed) return current;
  if (!completed) {
    return current?.workoutId === target.workoutId &&
      current.blockId === target.blockId &&
      current.setId === target.setId
      ? null
      : current;
  }
  return seconds ? { ...target, endsAt: now + seconds * 1000, duration: seconds } : null;
}

export function remainingSeconds(timer: Rest, now: number) {
  if (timer.finished) return 0;
  return Math.max(0, Math.ceil((timer.endsAt - (timer.pausedAt ?? now)) / 1000));
}

export function finishRest(current: Rest | null, expected: Rest, now: number): Rest | null {
  if (
    current !== expected ||
    current.finished ||
    current.pausedAt !== undefined ||
    now < current.endsAt
  )
    return current;
  return { ...current, finished: true };
}

export function togglePause(timer: Rest, now: number): Rest | null {
  if (!remainingSeconds(timer, now)) return null;
  if (timer.pausedAt === undefined) return { ...timer, pausedAt: now };
  return { ...timer, pausedAt: undefined, endsAt: timer.endsAt + (now - timer.pausedAt) };
}

export function extendRest(timer: Rest, now: number): Rest | null {
  if (!remainingSeconds(timer, now)) return null;
  return { ...timer, duration: timer.duration + 30, endsAt: timer.endsAt + 30000 };
}
