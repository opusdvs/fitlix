"use client";

import { useSyncExternalStore } from "react";

function subscribe(onChange: () => void) {
  let timer: number;
  function schedule() {
    window.clearTimeout(timer);
    const now = new Date();
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    timer = window.setTimeout(update, midnight.getTime() - now.getTime());
  }
  function update() {
    onChange();
    schedule();
  }
  schedule();
  document.addEventListener("visibilitychange", update);
  return () => {
    window.clearTimeout(timer);
    document.removeEventListener("visibilitychange", update);
  };
}

function localMidnight() {
  return new Date().setHours(0, 0, 0, 0);
}

export function useToday() {
  // Часовой пояс браузера неизвестен при SSR и первой отрисовке.
  const timestamp = useSyncExternalStore(subscribe, localMidnight, () => null);
  return timestamp === null ? null : new Date(timestamp);
}
