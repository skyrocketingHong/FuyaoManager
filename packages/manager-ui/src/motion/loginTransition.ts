import { useLayoutEffect, useRef, type MouseEvent } from "react";
import { resolveLoginWaveOrigin, type createLoginWaveEngine, type LoginWave, type LoginWavePointer } from "./loginWave";
import { isEntranceAnimation } from "./entrances";

type Engine = Pick<ReturnType<typeof createLoginWaveEngine>, "play" | "captureViewportSnapshot">;
type Trigger = { button: HTMLElement | null; pointer: LoginWavePointer | null };
export type LoginWaveTrigger = {
  /** Start alongside authentication. Await before committing the successful screen. */
  prepare: (input: Trigger) => Promise<number | undefined>;
  discard: (token: number | undefined) => void;
};

const preference = "(prefers-reduced-motion: reduce), (forced-colors: active)";

export function useLoginButton() {
  const ref = useRef<HTMLButtonElement>(null);
  const point = useRef<LoginWavePointer | null>(null);
  return {
    button: {
      ref,
      onClickCapture(event: MouseEvent<HTMLButtonElement>) {
        point.current = event.detail ? { x: event.clientX, y: event.clientY, time: performance.now() } : null;
      },
    },
    trigger(): Trigger {
      const pointer = point.current;
      point.current = null;
      return { button: ref.current, pointer };
    },
  };
}

export function createLoginTransition(engine: Engine, source: string, destination: string) {
  let stopPrevious: (() => void) | undefined;
  let generation = 0;

  function capture({ button, pointer }: Trigger, skipReduced: boolean) {
    const root = button?.closest<HTMLElement>(source);
    if (!button || !root || document.hidden || !window.innerWidth || !window.innerHeight) return;
    const reducedMotion = Boolean(root.hasAttribute("data-motion-paused") ||
      button.closest("[data-ui-skin]")?.matches("[data-ui-reduced-motion],[data-glass-still]")) || Boolean(window.matchMedia?.(preference).matches);
    if (reducedMotion && skipReduced) return;
    const viewportWidth = window.innerWidth, viewportHeight = window.innerHeight;
    const origin = resolveLoginWaveOrigin(button.getBoundingClientRect(), pointer, performance.now(), viewportWidth, viewportHeight);
    // Never delay a credential request or WebAuthn for a snapshot. Only the
    // current, still staged wave can consume it before the screen changes.
    const wave: LoginWave = { ...origin, viewportWidth, viewportHeight, contentCanvas: null, reducedMotion };
    const ready = reducedMotion ? Promise.resolve() : Promise.resolve()
      .then(() => engine.captureViewportSnapshot(root))
      .then(canvas => {
        wave.contentCanvas = canvas;
        wave.reducedMotion ||= root.hasAttribute("data-motion-paused");
      }).catch(() => {});
    return { wave, ready };
  }

  function play(wave: LoginWave) {
    stopPrevious?.();
    if (document.hidden) return;
    const host = document.createElement("div");
    host.setAttribute("aria-hidden", "true");
    host.setAttribute("data-login-wave-overlay", "");
    host.setAttribute("data-dw-skip", "");
    host.style.cssText = "position:fixed;inset:0;z-index:2000;overflow:hidden;pointer-events:none;contain:strict";
    const root = document.querySelector<HTMLElement>(destination);
    let dispose: (() => void) | undefined;
    function finish() {
      if (stopPrevious !== finish) return;
      stopPrevious = undefined;
      host.remove();
      dispose?.();
    }
    stopPrevious = finish;
    document.body.appendChild(host);
    try {
      dispose = engine.play(host, wave, finish, root ? {
        root, live: true,
        isEntrance: (animation) => isEntranceAnimation(animation) ||
          ("animationName" in animation && animation.animationName === "login-enter" &&
            Number.isFinite(animation.effect?.getComputedTiming().endTime)),
      } : undefined);
    } catch {
      finish();
    }
  }

  // A successful continuation may run after its login component has unmounted.
  function prepareLoginWave(button: HTMLElement | null, pointer: LoginWavePointer | null = null) {
    const current = ++generation;
    const captureResult = capture({ button, pointer }, true);
    if (!captureResult) return;
    const { wave, ready } = captureResult;
    return () => {
      void ready.then(() => {
        if (current !== generation || wave.reducedMotion || window.matchMedia?.(preference).matches ||
            wave.viewportWidth !== window.innerWidth || wave.viewportHeight !== window.innerHeight) return;
        generation++;
        play(wave);
      });
    };
  }

  function useLoginWave() {
    const { button, trigger } = useLoginButton();
    return { button, prepare() {
      try {
        const input = trigger();
        return prepareLoginWave(input.button, input.pointer);
      } catch { return undefined; }
    } };
  }

  // Keep the outgoing frame until the host commits its next authenticated
  // screen. Reset and unmount also invalidate captures that have yet to settle.
  function useLoginTransition(screen: string, reset: boolean, disabled = false): LoginWaveTrigger {
    const staged = useRef<{ id: number; wave: LoginWave } | undefined>(undefined);
    useLayoutEffect(() => () => {
      generation++;
      staged.current = undefined;
      stopPrevious?.();
    }, []);
    useLayoutEffect(() => {
      const next = staged.current;
      staged.current = undefined;
      stopPrevious?.();
      if (!disabled && !reset && next && next.id === generation) play(next.wave);
      generation++;
    }, [screen, reset, disabled]);
    return {
      async prepare(input) {
        if (disabled) return;
        const id = ++generation;
        staged.current = undefined;
        try {
          const result = capture(input, false);
          if (!result) return;
          await result.ready;
          if (generation !== id) return;
          staged.current = { id, wave: result.wave };
          return id;
        } catch { return; }
      },
      discard(token) {
        if (token !== undefined && staged.current?.id === token) staged.current = undefined;
      },
    };
  }

  return { useLoginWave, useLoginTransition, prepareLoginWave };
}
