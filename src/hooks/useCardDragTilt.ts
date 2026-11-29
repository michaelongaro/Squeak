import { useCallback, useEffect, useRef } from "react";

const MAX_TILT = 22;
const TILT_PER_PIXEL_PER_MS = 24;
const IDLE_DELAY_MS = 100;

function tiltFromSpeed(speed: number) {
  return Math.max(-MAX_TILT, Math.min(MAX_TILT, speed * TILT_PER_PIXEL_PER_MS));
}

export default function useCardDragTilt() {
  const tiltRef = useRef<HTMLDivElement>(null);
  const lastPointer = useRef<{ x: number; y: number; time: number } | null>(
    null,
  );
  const settleTimeout = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );

  const startTilt = useCallback((x: number, y: number) => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    lastPointer.current = { x, y, time: performance.now() };
  }, []);

  const updateTilt = useCallback((x: number, y: number) => {
    const face = tiltRef.current;
    const previous = lastPointer.current;
    if (!face || !previous) return;

    const time = performance.now();
    const elapsed = Math.max(8, time - previous.time);
    lastPointer.current = { x, y, time };

    const tiltX = tiltFromSpeed((y - previous.y) / elapsed);
    const tiltY = tiltFromSpeed((previous.x - x) / elapsed);
    const roll = -tiltY * 0.3;
    face.style.transform = `perspective(260px) rotateX(${tiltX}deg) rotateY(${tiltY}deg) rotateZ(${roll}deg)`;

    clearTimeout(settleTimeout.current);
    settleTimeout.current = setTimeout(() => {
      face.style.transform = "";
    }, IDLE_DELAY_MS);
  }, []);

  const endTilt = useCallback(() => {
    clearTimeout(settleTimeout.current);
    lastPointer.current = null;
    if (tiltRef.current) tiltRef.current.style.transform = "";
  }, []);

  useEffect(() => () => clearTimeout(settleTimeout.current), []);

  return { tiltRef, startTilt, updateTilt, endTilt };
}
