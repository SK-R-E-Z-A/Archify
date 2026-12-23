import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

// A number or boolean remembered across launches (panel sizes, collapsed flags).
export function usePersistentState<T extends number | boolean | string>(
  key: string,
  initial: T,
): [T, (next: T | ((previous: T) => T)) => void] {
  const storageKey = `archify.layout.${key}`;
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw === null) return initial;
      const parsed = JSON.parse(raw) as unknown;
      return typeof parsed === typeof initial ? (parsed as T) : initial;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(value));
    } catch {
      // Not persisted; the value still applies for this session.
    }
  }, [storageKey, value]);
  return [value, setValue];
}

export function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

/**
 * A draggable, keyboard-operable splitter between two fixed panels. Panels never move position;
 * the handle only changes the size of the panel it belongs to.
 *  - axis "x": a vertical bar that resizes a side panel's width.
 *  - axis "y": a horizontal bar that resizes the bottom panel's height.
 *  - direction: +1 when dragging right/down grows the panel, -1 when it shrinks it.
 */
export function ResizeHandle({
  axis,
  direction,
  size,
  min,
  max,
  onResize,
  onToggle,
  label,
  className = "",
}: {
  axis: "x" | "y";
  direction: 1 | -1;
  size: number;
  min: number;
  max: number;
  onResize: (next: number) => void;
  onToggle?: () => void;
  label: string;
  className?: string;
}) {
  const start = useRef<{ pointer: number; size: number } | null>(null);
  const [dragging, setDragging] = useState(false);

  const finish = useCallback(() => {
    start.current = null;
    setDragging(false);
    document.documentElement.classList.remove("is-resizing", "is-resizing-x", "is-resizing-y");
  }, []);

  useEffect(() => finish, [finish]);

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    start.current = { pointer: axis === "x" ? event.clientX : event.clientY, size };
    setDragging(true);
    document.documentElement.classList.add("is-resizing", axis === "x" ? "is-resizing-x" : "is-resizing-y");
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!start.current) return;
    const pointer = axis === "x" ? event.clientX : event.clientY;
    onResize(clamp(start.current.size + (pointer - start.current.pointer) * direction, min, max));
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const step = event.shiftKey ? 64 : 16;
    const grow = axis === "x" ? (direction === 1 ? "ArrowRight" : "ArrowLeft") : direction === 1 ? "ArrowDown" : "ArrowUp";
    const shrink = axis === "x" ? (direction === 1 ? "ArrowLeft" : "ArrowRight") : direction === 1 ? "ArrowUp" : "ArrowDown";
    if (event.key === grow) onResize(clamp(size + step, min, max));
    else if (event.key === shrink) onResize(clamp(size - step, min, max));
    else if (event.key === "Home") onResize(min);
    else if (event.key === "End") onResize(max);
    else if ((event.key === "Enter" || event.key === " ") && onToggle) onToggle();
    else return;
    event.preventDefault();
  }

  return (
    <div
      role="separator"
      tabIndex={0}
      aria-label={label}
      aria-orientation={axis === "x" ? "vertical" : "horizontal"}
      aria-valuenow={Math.round(size)}
      aria-valuemin={min}
      aria-valuemax={max}
      title={`${label} (drag, arrow keys, or double-click to ${onToggle ? "collapse" : "reset"})`}
      className={`resize-handle resize-handle-${axis} ${dragging ? "dragging" : ""} ${className}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={finish}
      onPointerCancel={finish}
      onLostPointerCapture={finish}
      onDoubleClick={onToggle}
      onKeyDown={onKeyDown}
    />
  );
}
