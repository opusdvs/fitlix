"use client";

import { useLayoutEffect, useRef, type RefObject } from "react";

// Leave room to scroll past the fixed buttons even when an error or long label wraps.
export function useActionsHeight(container: RefObject<HTMLElement | null>, visible: boolean) {
  const actions = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = container.current;
    const bar = actions.current;
    if (!root || !bar) return;
    const measure = () => root.style.setProperty("--actions-height", `${bar.offsetHeight}px`);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    return () => observer.disconnect();
  }, [container, visible]);
  return actions;
}
