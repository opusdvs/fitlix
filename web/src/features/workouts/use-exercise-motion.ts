"use client";

import { useLayoutEffect, useRef, type RefObject } from "react";

const reducedMotion = "(prefers-reduced-motion: reduce)";
const timing = {
  add: { duration: 180, easing: "ease-out" },
  remove: { duration: 200, easing: "ease-out" },
  move: { duration: 240, easing: "ease-in-out" },
};

function play(
  row: Element,
  frames: Keyframe[],
  options: KeyframeAnimationOptions,
  done?: () => void,
) {
  const preference = window.matchMedia(reducedMotion);
  if (preference.matches) return done?.();
  const animation = row.animate(frames, options);
  const stop = () => animation.cancel();
  preference.addEventListener("change", stop);
  animation.onfinish = animation.oncancel = () => {
    preference.removeEventListener("change", stop);
    done?.();
  };
}

// Remove the real inputs immediately. The fading copy cannot receive focus or submit data.
function fadeOut(list: HTMLOListElement, card: Element) {
  const { top, left, width, bottom } = card.getBoundingClientRect();
  if (top >= window.innerHeight || bottom <= 0) return;
  const copy = document.createElement("div");
  copy.className = list.className;
  copy.dataset.plan = list.dataset.plan;
  copy.append(card.cloneNode(true));
  copy.inert = true;
  copy.setAttribute("aria-hidden", "true");
  for (const node of copy.querySelectorAll("[id]")) node.removeAttribute("id");
  Object.assign(copy.style, {
    position: "fixed",
    top: `${top}px`,
    left: `${left}px`,
    width: `${width}px`,
    pointerEvents: "none",
  });
  document.body.append(copy);
  play(copy, [{ opacity: 1 }, { opacity: 0 }], timing.remove, () => copy.remove());
}

// The picker unmounts the list. Only animate the blocks selected on this visit.
export function showAddedExercises(root: HTMLElement, ids: string[]) {
  for (const id of ids) {
    const row = root.querySelector(`[data-block="${id}"]`);
    if (row && !row.getAnimations().length) {
      play(
        row,
        [
          { opacity: 0, transform: "translateY(8px)" },
          { opacity: 1, transform: "none" },
        ],
        timing.add,
      );
    }
  }
}

export function useExerciseMotion(list: RefObject<HTMLOListElement | null>) {
  const pending = useRef<{ positions: Map<Element, number>; moved?: string } | null>(null);

  function capture(action: "move" | "remove", id: string) {
    const positions = new Map<Element, number>();
    const root = list.current;
    if (root && !window.matchMedia(reducedMotion).matches) {
      const top = root.getBoundingClientRect().top;
      for (const row of root.children) {
        // Include the drag offset and any unfinished move, independent of scrolling.
        const card = row.firstElementChild ?? row;
        positions.set(row, card.getBoundingClientRect().top - top);
        if (action === "remove" && row.getAttribute("data-block") === id) fadeOut(root, card);
      }
    }
    pending.current = { positions, moved: action === "move" ? id : undefined };
  }

  useLayoutEffect(() => {
    const before = pending.current;
    pending.current = null;
    const root = list.current;
    if (!before || !root) return;
    const rows = Array.from(root.children);
    for (const row of rows) for (const animation of row.getAnimations()) animation.cancel();
    const moved = rows.find((row) => row.getAttribute("data-block") === before.moved);
    const handle = moved?.querySelector<HTMLButtonElement>("[data-handle]");
    handle?.focus({ preventScroll: true });
    handle?.scrollIntoView({ block: "nearest" });
    if (!before.positions.size || window.matchMedia(reducedMotion).matches) return;
    const top = root.getBoundingClientRect().top;
    for (const row of rows) {
      const start = before.positions.get(row);
      if (start === undefined) continue;
      const delta = start - (row.getBoundingClientRect().top - top);
      if (!delta) continue;
      play(
        row,
        [{ transform: `translateY(${delta}px)` }, { transform: "translateY(0)" }],
        moved ? timing.move : timing.remove,
      );
    }
  });

  return capture;
}
