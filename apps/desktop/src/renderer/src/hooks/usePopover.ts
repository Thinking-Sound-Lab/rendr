import { useEffect, useLayoutEffect, useRef, useState } from "react";

/** Space kept between a popover and the window's edge, plus the gap to its button. */
const EDGE = 18;

/**
 * Open state for a popover that closes on Escape or on a click outside `ref`. `room` says which way it
 * opens (up, unless there's more space below) and how tall it may be, so it always fits the window.
 */
export function usePopover<T extends HTMLElement>() {
  const [open, setOpen] = useState(false);
  const [room, setRoom] = useState({ up: true, maxHeight: 480 });
  const ref = useRef<T>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  // Measured before the popover paints, and again when the window resizes.
  useLayoutEffect(() => {
    if (!open) return;
    const measure = () => {
      const anchor = ref.current?.getBoundingClientRect();
      if (!anchor) return;
      const above = anchor.top - EDGE;
      const below = window.innerHeight - anchor.bottom - EDGE;
      const up = above >= below;
      setRoom({ up, maxHeight: Math.max(160, up ? above : below) });
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [open]);

  return { open, setOpen, ref, room };
}
