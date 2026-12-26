import { useCallback, useLayoutEffect, useRef, useState } from "react";

/** Spread stageProps on both planes and put stageRef on the foreground plane.
 * Stop forwarding input immediately, but keep the current frame until it fades.
 * Losing availability (e.g. a hidden document) always suspends synchronously.
 */
export function useDecorationMotion({ available, paused }: { available: boolean; paused: boolean }) {
  const stageRef = useRef<HTMLDivElement>(null);
  const hidden = !available || paused;
  const pausedRef = useRef(hidden);
  const isPaused = useCallback(() => pausedRef.current, []);
  const [settled, setSettled] = useState(hidden);
  const effectsPaused = !available || (paused && settled);

  useLayoutEffect(() => {
    pausedRef.current = hidden;
    if (!available || !hidden) {
      setSettled(hidden);
      return;
    }
    // Fireworks switch to a fallback image and scriptless frames shrink on pause.
    // Wait only for the stage opacity, never for looping effects inside the stage.
    const fade = stageRef.current?.getAnimations?.().find(animation =>
      "transitionProperty" in animation && animation.transitionProperty === "opacity");
    if (!fade) {
      setSettled(true);
      return;
    }
    let current = true;
    const settle = () => { if (current) setSettled(true); };
    void fade.finished.then(settle, settle);
    return () => { current = false; };
  }, [available, hidden]);

  const stageProps = {
    "data-decoration-stage": "",
    "data-paused": hidden || undefined,
    "data-available": available || undefined,
    "data-effects-paused": effectsPaused || undefined,
    "aria-hidden": true,
    inert: true,
  } as const;
  return { stageRef, stageProps, effectsPaused, isPaused };
}
