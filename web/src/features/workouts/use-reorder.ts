"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";

type Gesture = {
  pointer: number;
  id: string;
  handle: HTMLButtonElement;
  index: number;
  startY: number;
  y: number;
  offset: number;
};
type Preview = { from: number; to: number; shift: number };

// Compare the pointer with the other handles. A block can extend far below
// its handle when the exercise has many sets.
function measure(list: HTMLOListElement, gesture: Gesture): Preview {
  const { index: from, y, offset } = gesture;
  const rows = Array.from(list.children);
  const to = rows.filter((row, index) => {
    if (index === from) return false;
    const rect = (row.querySelector("[data-handle]") ?? row).getBoundingClientRect();
    return y >= rect.top + rect.height / 2;
  }).length;
  const bounds = list.getBoundingClientRect();
  const rect = rows[from].getBoundingClientRect();
  const top = Math.max(bounds.top, Math.min(y - offset, bounds.bottom - rect.height));
  return { from, to, shift: top - rect.top };
}

export function useReorder(move: (id: string, position: number) => void) {
  const list = useRef<HTMLOListElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const dragged = useRef(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const active = preview !== null;

  function cancel() {
    gesture.current = null;
    setPreview(null);
  }

  useEffect(() => {
    if (!active) return;
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") cancel();
    }
    let frame: number;
    function scroll() {
      const current = gesture.current;
      if (!current || !list.current) return;
      if (!list.current.children[current.index]?.contains(current.handle)) return cancel();
      const bounds = list.current.getBoundingClientRect();
      const bottom =
        window.innerHeight - parseFloat(getComputedStyle(list.current).scrollMarginBottom);
      const edge = 56;
      const up = current.y < edge && bounds.top < 0;
      const down = current.y > bottom - edge && bounds.bottom > bottom;
      const speed = up ? -1 : down ? 1 : 0;
      if (speed) {
        const before = window.scrollY;
        window.scrollBy(0, speed * 10);
        if (window.scrollY !== before) setPreview(measure(list.current, current));
      }
      frame = requestAnimationFrame(scroll);
    }
    frame = requestAnimationFrame(scroll);
    window.addEventListener("keydown", escape);
    window.addEventListener("blur", cancel);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("keydown", escape);
      window.removeEventListener("blur", cancel);
    };
  }, [active]);

  function handle(id: string, index: number, toggle: () => void) {
    return {
      onPointerDown(event: PointerEvent<HTMLButtonElement>) {
        if (!event.isPrimary || event.button !== 0 || !list.current) return;
        const handle = event.currentTarget;
        handle.setPointerCapture(event.pointerId);
        dragged.current = false;
        gesture.current = {
          pointer: event.pointerId,
          id,
          handle,
          index,
          startY: event.clientY,
          y: event.clientY,
          offset: event.clientY - list.current.children[index].getBoundingClientRect().top,
        };
      },
      onPointerMove(event: PointerEvent<HTMLButtonElement>) {
        const current = gesture.current;
        if (!current || current.pointer !== event.pointerId || !list.current) return;
        if (current.index !== index) return cancel();
        current.y = event.clientY;
        if (!dragged.current && Math.abs(current.y - current.startY) < 5) return;
        dragged.current = true;
        setPreview(measure(list.current, current));
      },
      onPointerUp(event: PointerEvent<HTMLButtonElement>) {
        const current = gesture.current;
        if (!current || event.pointerId !== current.pointer) return;
        if (dragged.current && list.current?.children[current.index]?.contains(current.handle)) {
          current.y = event.clientY;
          const { to } = measure(list.current, current);
          if (to !== current.index) move(current.id, to);
        }
        cancel();
      },
      onLostPointerCapture: cancel,
      onPointerCancel: cancel,
      onClick(event: React.MouseEvent) {
        if (!event.detail || !dragged.current) toggle();
      },
    };
  }

  return { list, preview, handle };
}
