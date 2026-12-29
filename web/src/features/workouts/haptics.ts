export function vibrate(durationMs: number) {
  if (document.visibilityState !== "visible") return;
  try {
    navigator.vibrate?.(durationMs);
  } catch {
    // Vibration can be blocked even when the browser exposes the API.
  }
}
