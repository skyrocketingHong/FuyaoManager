// Full-screen login transition from robot-platform 4d6ee93d1. Each host supplies
// its existing distortion-waves implementation and owns authentication, the
// allowed source surface, and whether a destination may be captured at all.
import { liveLoginLens, type LensFront, type LensStyle } from "./loginLens";

type Point = { x: number; y: number };
type Rect = Point & { w: number; h: number };
type WaveStyle = LensStyle & { anticipation: number; blur: number; cornerRadius: number; rimPulse: number; hairlineWidth: number; particleSize: number };
type Front = LensFront & { glow: number; rim: number; moved: number; hasCleared: boolean };
type Particle = { size: number };
type Spot = Point & { a: number };
type Frame = { floor: number; gain: number; round: boolean; same: boolean };
type Renderer<S, F> = {
  readonly ok: boolean;
  readonly lost: boolean;
  readonly maxTextureSize: number;
  setSize(width: number, height: number): void;
  setBlur(radius: number): void;
  setScreen(image: HTMLCanvasElement, width: number, height: number, blur: number, slot: "content" | "revealed"): void;
  render(front: F, style: S, lumps: Float32Array, dots: { data: Float32Array; count: number }, frame: Frame): void;
  dispose(): void;
};

type WaveKit<S, F, P> = {
  defaultStyle(type: "vertical"): S;
  singlePalette?(color: [number, number, number]): unknown;
  duration(style: S): number;
  newFront(): F;
  waveFront(progress: number, source: Rect, width: number, height: number, style: S, focus: Point | null, out?: F): F;
  makeParticles(style: S): P[];
  particleAt(particle: P, front: F, source: Rect, style: S, out: Spot): Spot;
  rimLumps(time: number, width: number, height: number, cornerRadius: number, pulse: number): Float32Array;
  smooth(a: number, b: number, x: number): number;
  snapshot(root: HTMLElement, options: {
    width: number; height: number; scale: number; background: string;
    skip(element: Element): boolean;
    force(element: Element): Record<string, string> | undefined;
    into?: HTMLCanvasElement;
  }): Promise<{ canvas: HTMLCanvasElement }>;
  // Infer frame types from newFront and defaultStyle. The renderer also
  // accepts null while idle, which must not widen the active frame type.
  WaveRenderer: new (canvas: HTMLCanvasElement, options: { alpha: boolean }) => NoInfer<Renderer<S, F>>;
};

export type LoginWave = {
  source: Rect;
  focus: Point | null;
  viewportWidth: number;
  viewportHeight: number;
  contentCanvas: HTMLCanvasElement | null;
  reducedMotion: boolean;
};

export type LoginWaveDestination = {
  root: HTMLElement;
  /** Use the browser compositor for isolated pages and authenticated surfaces. */
  live?: boolean;
  isSettled?(root: HTMLElement): boolean;
  isEntrance(animation: Animation): boolean;
};

const handoffDurationSec = 0.16;
const crossfadeDurationMs = 200;
const destinationCaptureDeadlineMs = 200;
const liveContentWaitMs = 1000;
const destinationRefreshIntervalMs = 180;
const maxDestinationRefreshes = 2;

export type LoginWavePointer = { x: number; y: number; time: number };

export type LoginWaveViewport = {
  width: number;
  height: number;
  scale: number;
  vw: number;
  vh: number;
  backingScale: number;
  canvasWidth: number;
  canvasHeight: number;
};

export type LoginWaveMilestones = {
  total: number;
  launchAt: number;
  clearAt: number;
};

// Matches distortion-waves' viewport area normalization and GPU pixel budget.
const referenceArea = 393 * 852;
const maxCanvasPixels = 9_000_000;
const pointerMaxAgeMs = 2000;
const pointerTolerancePx = 8;
const defaultMaxTextureSize = 4096;
const defaultCaptureTimeoutMs = 450;

const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);

export function computeLoginWaveViewport(
  width: number,
  height: number,
  dpr = 1,
  maxTextureSize = defaultMaxTextureSize,
): LoginWaveViewport {
  const safeWidth = Math.max(1, width);
  const safeHeight = Math.max(1, height);
  const safeDpr = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
  const safeMaxTexture = Number.isFinite(maxTextureSize) && maxTextureSize > 0 ? maxTextureSize : defaultMaxTextureSize;
  const scale = clamp(Math.sqrt((safeWidth * safeHeight) / referenceArea), 0.6, 2.2);
  const backingScale = Math.min(
    safeDpr,
    Math.sqrt(maxCanvasPixels / (safeWidth * safeHeight)),
    safeMaxTexture / safeWidth,
    safeMaxTexture / safeHeight,
  );
  return {
    width: safeWidth,
    height: safeHeight,
    scale,
    vw: safeWidth / scale,
    vh: safeHeight / scale,
    backingScale,
    canvasWidth: Math.max(1, Math.round(safeWidth * backingScale)),
    canvasHeight: Math.max(1, Math.round(safeHeight * backingScale)),
  };
}

export function scaleRectToViewport(
  rect: Rect,
  fromWidth: number,
  fromHeight: number,
  toWidth: number,
  toHeight: number,
): Rect {
  const sx = fromWidth > 0 ? toWidth / fromWidth : 1;
  const sy = fromHeight > 0 ? toHeight / fromHeight : 1;
  return { x: rect.x * sx, y: rect.y * sy, w: rect.w * sx, h: rect.h * sy };
}

export function scalePointToViewport(
  point: Point | null,
  fromWidth: number,
  fromHeight: number,
  toWidth: number,
  toHeight: number,
): Point | null {
  if (!point) return null;
  const sx = fromWidth > 0 ? toWidth / fromWidth : 1;
  const sy = fromHeight > 0 ? toHeight / fromHeight : 1;
  return { x: point.x * sx, y: point.y * sy };
}

export function resolveLoginWaveOrigin(
  buttonRect: Pick<DOMRectReadOnly, "left" | "top" | "width" | "height"> | null | undefined,
  pointer: LoginWavePointer | null | undefined,
  now: number,
  viewportWidth: number,
  viewportHeight: number,
): { source: Rect; focus: Point | null } {
  const source: Rect = buttonRect && buttonRect.width > 0 && buttonRect.height > 0
    ? { x: buttonRect.left, y: buttonRect.top, w: buttonRect.width, h: buttonRect.height }
    : (() => {
        const w = Math.min(Math.max(viewportWidth - 48, 120), 360);
        const h = 48;
        return { x: (viewportWidth - w) / 2, y: Math.max(0, viewportHeight * 0.65 - h / 2), w, h };
      })();

  const freshPointer = pointer && now - pointer.time <= pointerMaxAgeMs ? pointer : null;
  const insideButton = freshPointer &&
    freshPointer.x >= source.x - pointerTolerancePx &&
    freshPointer.x <= source.x + source.w + pointerTolerancePx &&
    freshPointer.y >= source.y - pointerTolerancePx &&
    freshPointer.y <= source.y + source.h + pointerTolerancePx;

  return {
    source,
    focus: insideButton ? { x: freshPointer.x, y: freshPointer.y } : null,
  };
}

function isTransparentColor(color: string | null | undefined) {
  return !color || color === "transparent" || /(?:,|\/)\s*0(?:\.0+)?%?\s*\)$/.test(color);
}

export function resolveOpaqueBackground(element: Element | null): string {
  if (typeof window !== "undefined" && typeof getComputedStyle === "function") {
    for (let current = element; current; current = current.parentElement) {
      const color = getComputedStyle(current).backgroundColor;
      if (!isTransparentColor(color)) return color;
    }
    for (const fallback of [document.body, document.documentElement]) {
      if (!fallback) continue;
      const color = getComputedStyle(fallback).backgroundColor;
      if (!isTransparentColor(color)) return color;
    }
  }
  if (typeof document !== "undefined" && document.documentElement?.classList.contains("dark")) {
    return "#10151d";
  }
  return "#f2f5fa";
}

export function supportsWebGL2(): boolean {
  if (typeof document === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2");
    if (!gl) return false;
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  } catch {
    return false;
  }
}

export function zeroBorderStyleOverrides(style: Pick<
  CSSStyleDeclaration,
  | "borderTopWidth"
  | "borderTopStyle"
  | "borderRightWidth"
  | "borderRightStyle"
  | "borderBottomWidth"
  | "borderBottomStyle"
  | "borderLeftWidth"
  | "borderLeftStyle"
  | "outlineWidth"
  | "outlineStyle"
>): Record<string, string> | undefined {
  let overrides: Record<string, string> | undefined;
  const set = (property: string, value: string) => {
    overrides ??= {};
    overrides[property] = value;
  };
  // Tailwind 4 preflight sets `border: 0 solid` on `*`. distortion-waves' snapshot omits
  // `border-*-width: 0px` when it matches the default div baseline while emitting
  // `border-*-style: solid`, which causes browsers to paint default 3px medium borders.
  if (style.borderTopWidth === "0px" && style.borderTopStyle !== "none") set("border-top-style", "none");
  if (style.borderRightWidth === "0px" && style.borderRightStyle !== "none") set("border-right-style", "none");
  if (style.borderBottomWidth === "0px" && style.borderBottomStyle !== "none") set("border-bottom-style", "none");
  if (style.borderLeftWidth === "0px" && style.borderLeftStyle !== "none") set("border-left-style", "none");
  if (style.outlineWidth === "0px" && style.outlineStyle !== "none") set("outline-style", "none");
  return overrides;
}

function createOverlayCanvas(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.setAttribute("data-dw-skip", "");
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.position = "absolute";
  canvas.style.inset = "0";
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  canvas.style.display = "block";
  canvas.style.pointerEvents = "none";
  return canvas;
}

export function createLoginWaveEngine<S extends WaveStyle, F extends Front, P extends Particle>(kit: WaveKit<S, F, P>) {
  const { WaveRenderer, defaultStyle, duration, makeParticles, newFront, particleAt, rimLumps, smooth, snapshot, waveFront } = kit;
  function createLoginWaveStyle(scale: number, scope?: HTMLElement | null): S {
    const style = defaultStyle("vertical");
    const root = typeof document === "undefined" ? null : scope ?? document.documentElement;
    const color = root?.hasAttribute("data-ui-effects") ? getComputedStyle(root).getPropertyValue("--primary").trim() : "";
    const tint = /^#[a-f0-9]{6}$/i.test(color) ? parseInt(color.slice(1), 16) : undefined;
    const rootScale = Math.sqrt(Math.max(scale, 0.25));
    return {
      ...style,
      ...(tint !== undefined && kit.singlePalette && {
        palette: kit.singlePalette([tint >> 16, (tint >> 8) & 255, tint & 255]),
      }),
      // Full-screen viewport edges have square corners so rim glow and hairline hug every edge cleanly.
      cornerRadius: 0,
      hairlineWidth: style.hairlineWidth / rootScale,
      particleSize: style.particleSize / rootScale,
    };
  }

  function computeWaveMilestones(
    sourcePt: Rect,
    vw: number,
    vh: number,
    style: S,
    focusPt: Point | null,
  ): LoginWaveMilestones {
    const total = duration(style);
    const launchAt = style.anticipation / total;
    const clearedAt = (progress: number) => waveFront(progress, sourcePt, vw, vh, style, focusPt).hasCleared;
    if (!clearedAt(1)) {
      return { total, launchAt, clearAt: 1 };
    }
    let low = launchAt;
    let high = 1;
    for (let step = 0; step < 22; step++) {
      const mid = (low + high) / 2;
      if (clearedAt(mid)) high = mid;
      else low = mid;
    }
    return { total, launchAt, clearAt: high };
  }

  async function captureViewportSnapshot(
    root: HTMLElement | null,
    options: {
      maxTextureSize?: number;
      into?: HTMLCanvasElement;
      timeoutMs?: number;
    } = {},
  ): Promise<HTMLCanvasElement | null> {
    if (!root || !root.isConnected || typeof window === "undefined") return null;
    const width = window.innerWidth;
    const height = window.innerHeight;
    if (width <= 0 || height <= 0) return null;
    const rect = root.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    const viewport = computeLoginWaveViewport(width, height, window.devicePixelRatio || 1, options.maxTextureSize);
    const background = resolveOpaqueBackground(root);
    const rootForce: Record<string, string> = {
      "border-radius": "0",
      position: "absolute",
      left: `${rect.left}px`,
      top: `${rect.top}px`,
      right: "auto",
      bottom: "auto",
      margin: "0",
      transform: "none",
      translate: "none",
      rotate: "none",
      scale: "none",
      opacity: "1",
      visibility: "visible",
      width: `${rect.width}px`,
      height: `${rect.height}px`,
      "box-sizing": "border-box",
      "min-width": "0",
      "min-height": "0",
      "max-width": "none",
      "max-height": "none",
    };

    // Keep the space occupied by controls and feedback without copying their
    // contents. Otherwise the submit button jumps away from the wave origin.
    const outlines = new Map<Element, Record<string, string>>();
    const fields = root.querySelectorAll?.<HTMLElement>("input:not([type=hidden]), textarea, select, [role=alert]") ?? [];
    try {
      for (const field of fields) {
        if (field.closest("[data-wave-private],[data-dw-skip]") || field.parentElement?.closest("[role=alert]")) continue;
        const rect = field.getBoundingClientRect();
        if (!rect.width || !rect.height) continue;
        const style = getComputedStyle(field);
        const box = document.createElement("span");
        box.setAttribute("aria-hidden", "true");
        box.style.cssText = "position:fixed;visibility:hidden;pointer-events:none;inset:0 auto auto 0";
        outlines.set(box, {
          position: "static", visibility: "visible", display: style.display, "box-sizing": "border-box",
          "vertical-align": "middle",
          width: rect.width + "px", height: rect.height + "px", margin: style.margin,
          border: style.border, "border-radius": style.borderRadius, "background-color": style.backgroundColor,
          flex: style.flex,
        });
        field.before(box);
      }
      const work = snapshot(root, {
        width,
        height,
        scale: viewport.backingScale,
        background,
        // Skip before serialization. The renderer would otherwise copy input values.
        skip: (element) => element.matches(
          "input,textarea,select,[contenteditable],[role=alert],[data-wave-private],[data-dw-skip],[data-dw-live],iframe,script",
        ),
        force: (element) => {
          if (outlines.has(element)) return outlines.get(element);
          const borderFix = zeroBorderStyleOverrides(getComputedStyle(element));
          if (element.hasAttribute("data-login-text")) return { ...borderFix, opacity: "1", filter: "none" };
          if (element === root) return borderFix ? { ...borderFix, ...rootForce } : rootForce;
          return borderFix;
        },
        into: options.into,
      }).then((result) => result.canvas).catch(() => null);

      const timeoutMs = options.timeoutMs ?? defaultCaptureTimeoutMs;
      if (timeoutMs <= 0) return await work;

      let timer = 0;
      const timeout = new Promise<null>((resolve) => {
        timer = window.setTimeout(() => resolve(null), timeoutMs);
      });
      try {
        return await Promise.race([work, timeout]);
      } finally {
        window.clearTimeout(timer);
      }
    } finally {
      for (const box of outlines.keys()) box.remove();
    }
  }

  function play(host: HTMLElement, wave: LoginWave, onComplete: () => void, destination?: LoginWaveDestination) {
    let closed = false;
    let raf = 0;
    let safetyTimer = 0;
    let deadlineTimer = 0;
    let settleRaf = 0;
    let observer: MutationObserver | undefined;
    let renderer: Renderer<S, F> | undefined;
    let destinationDirty = false;
    let lens: ReturnType<typeof liveLoginLens>;
    let handedOff = false;
    const canvas = createOverlayCanvas();
    let fallback: HTMLCanvasElement | undefined;
    const preference = window.matchMedia?.("(prefers-reduced-motion: reduce), (forced-colors: active)");

    function dispose() {
      if (closed) return;
      closed = true;
      cancelAnimationFrame(raf);
      cancelAnimationFrame(settleRaf);
      window.clearTimeout(safetyTimer);
      window.clearTimeout(deadlineTimer);
      observer?.disconnect();
      window.removeEventListener("resize", resize);
      window.removeEventListener("pagehide", finish);
      document.removeEventListener("visibilitychange", finish);
      preference?.removeEventListener("change", finish);
      canvas.removeEventListener("webglcontextlost", finish);
      lens?.dispose();
      canvas.remove();
      fallback?.remove();
      if (renderer) {
        renderer.dispose();
        canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext();
      }
    }
    function finish() {
      if (closed) return;
      try { dispose(); } finally { onComplete(); }
    }

    // The real destination remains live, including keyboard and explicit stop controls.
    host.style.pointerEvents = "none";
    host.appendChild(canvas);
    window.addEventListener("pagehide", finish);
    document.addEventListener("visibilitychange", finish);
    preference?.addEventListener("change", finish);

    let geom: LoginWaveViewport;
    let style: S;
    let particles: P[] = [];
    let dots = { data: new Float32Array(0), count: 0 };
    let sourcePt: Rect;
    let focusPt: Point | null;
    let milestones: LoginWaveMilestones;
    const front = newFront();
    const spot = { x: 0, y: 0, a: 0 };
    const frame: Frame = { floor: 1, gain: 1, round: true, same: true };

    function resize() {
      if (!renderer || closed) return;
      const rect = host.getBoundingClientRect();
      const width = rect.width || window.innerWidth;
      const height = rect.height || window.innerHeight;
      geom = computeLoginWaveViewport(width, height, window.devicePixelRatio || 1, renderer.maxTextureSize);
      canvas.width = geom.canvasWidth;
      canvas.height = geom.canvasHeight;
      style = createLoginWaveStyle(geom.scale, host.closest<HTMLElement>("[data-ui-skin]"));
      sourcePt = scaleRectToViewport(wave.source, wave.viewportWidth, wave.viewportHeight, geom.vw, geom.vh);
      focusPt = scalePointToViewport(wave.focus, wave.viewportWidth, wave.viewportHeight, geom.vw, geom.vh);
      milestones = computeWaveMilestones(sourcePt, geom.vw, geom.vh, style, focusPt);
      particles = makeParticles(style);
      dots = { data: new Float32Array(particles.length * 3), count: 0 };
      renderer.setSize(geom.vw, geom.vh);
      renderer.setBlur(style.blur);
      destinationDirty = true;
    }

    let revealedReady = false;
    let revealedBusy = false;
    let destinationCapturedOnce = false;
    let lastRevealedAt = 0;
    let refreshCount = 0;
    let revealedScratch: HTMLCanvasElement | undefined;
    let mode: "lens" | "live" | null = null;
    let progress = 0;
    let start = -1;
    let launchDeadline = 0;
    const hasContent = Boolean(wave.contentCanvas);
    // Without the outgoing frame, anticipation would leave the live page fully
    // visible for half a second before the wave starts moving.
    const initialProgress = () => !hasContent && destination?.live ? milestones.launchAt : 0;

    // An isolated document cannot be rasterized from its parent. Never cover
    // the live module with an empty rectangle from a snapshot of its shell.
    const canCapture = () => destination && !destination.live && !destination.root.querySelector("iframe");
    const colourOnly = { floor: 0, gain: 0, round: true, same: true };
    const noDots = { data: new Float32Array(0), count: 0 };
    function finishEntrances(target: LoginWaveDestination) {
      for (const animation of target.root.getAnimations?.({ subtree: true }) ?? []) {
        if (animation.playState === "running" && animation.playbackRate > 0 && target.isEntrance(animation)) {
          animation.finish();
        }
      }
    }
    const captureDestination = async () => {
      if (closed || !destination || !renderer || revealedBusy || !canCapture()) return;
      revealedBusy = true;
      destinationCapturedOnce = true;
      destinationDirty = false;
      try {
        finishEntrances(destination);
        const captured = await captureViewportSnapshot(destination.root, {
          maxTextureSize: renderer.maxTextureSize, into: revealedScratch, timeoutMs: 360,
        });
        if (closed || renderer.lost || !captured || !canCapture()) return;
        revealedScratch = captured;
        renderer.setScreen(captured, geom.vw, geom.vh, style.blur, "revealed");
        revealedReady = true;
        lastRevealedAt = performance.now();
      } catch {
        // Continue bending the login surface over the live page.
      } finally {
        revealedBusy = false;
      }
    };

    function captureWhenSettled() {
      if (closed || destinationCapturedOnce) return;
      window.clearTimeout(deadlineTimer);
      void captureDestination();
    }

    function tick(now: number) {
      if (closed || !renderer) return;
      if (renderer.lost) return finish();
      try {
        if (start < 0) {
          start = now;
          launchDeadline = now + style.anticipation * 1000 + liveContentWaitMs;
        }
        const durationMs = milestones.total * 1000;
        progress = clamp(initialProgress() + (now - start) / durationMs, 0, 1);
        if (progress >= 1) return finish();
        // Keep the sanitized login frame in place while the live page mounts.
        // Never hold a transparent overlay or stall on an unavailable page.
        const waiting = !mode && progress > milestones.launchAt && (
          !revealedReady && revealedBusy ||
          hasContent && destination?.live && now < launchDeadline && destination.isSettled?.(destination.root) === false
        );
        if (waiting) {
          progress = milestones.launchAt;
          start = now - progress * durationMs;
        }
        waveFront(progress, sourcePt, geom.vw, geom.vh, style, focusPt, front);
        if (progress > milestones.launchAt && mode === null) {
          // Choose once per transition, before the first expanding frame.
          mode = revealedReady && canCapture() ? "lens" : "live";
          frame.same = mode === "live";
          if (mode === "live" && (hasContent || destination?.live)) {
            lens = liveLoginLens(host, canvas, destination?.root, hasContent);
            if (!lens) return finish();
          }
        }
        const strength = 1 - smooth(milestones.clearAt, milestones.clearAt + handoffDurationSec / milestones.total, progress);
        if (mode === "lens") frame.floor = strength;
        dots.count = 0;
        if (front.time > 0) {
          for (const particle of particles) {
            particleAt(particle, front, sourcePt, style, spot);
            if (spot.a <= 0.002) continue;
            const index = dots.count++ * 3;
            dots.data[index] = spot.x;
            dots.data[index + 1] = spot.y;
            dots.data[index + 2] = Math.floor(particle.size * 10) + Math.min(spot.a, 0.999);
          }
        }
        const lumps = rimLumps(front.time, geom.vw, geom.vh, style.cornerRadius, style.rimPulse);
        if (mode === "live" && lens) {
          if (strength > 0) {
            // Split the unmodified renderer into a lensed source and a transparent
            // colour pass. Only the source is masked. Trails and particles cross
            // the front and continue over the destination after handoff.
            if (hasContent && !front.hasCleared) renderer.render({ ...front, glow: 0, rim: 0 }, style, lumps, noDots, frame);
            lens.update(front, style, geom.vw, geom.vh, geom.scale, strength, front.hasCleared);
          } else {
            lens.dispose();
            lens = undefined;
            handedOff = true;
          }
          renderer.render(front, style, lumps, dots, colourOnly);
        } else {
          renderer.render(front, style, lumps, dots, handedOff ? colourOnly : frame);
        }
        if (mode === "lens" && progress < milestones.clearAt && destinationDirty && !revealedBusy &&
            refreshCount < maxDestinationRefreshes && now - lastRevealedAt >= destinationRefreshIntervalMs) {
          refreshCount++;
          void captureDestination();
        }
        raf = requestAnimationFrame(tick);
      } catch {
        finish();
      }
    }

    try {
      if (document.hidden) {
        finish();
        return dispose;
      }
      if (!wave.reducedMotion && !preference?.matches) {
        try { renderer = new WaveRenderer(canvas, { alpha: true }); } catch { /* Use the 2D fade below. */ }
      }
      if (!renderer?.ok) {
        if (!wave.contentCanvas) {
          finish();
          return dispose;
        }
        // A WebGL canvas cannot also acquire a 2D context.
        fallback = wave.contentCanvas;
        canvas.remove();
        fallback.style.cssText = canvas.style.cssText;
        fallback.setAttribute("data-dw-skip", "");
        fallback.setAttribute("aria-hidden", "true");
        host.appendChild(fallback);
        if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: "instant" });
        const fade = fallback.animate([{ opacity: 1 }, { opacity: 0 }], { duration: crossfadeDurationMs, easing: "ease-out", fill: "forwards" });
        void fade.finished.then(finish, finish);
        safetyTimer = window.setTimeout(finish, crossfadeDurationMs + 800);
        return dispose;
      }

      resize();
      if (wave.contentCanvas) renderer.setScreen(wave.contentCanvas, geom!.vw, geom!.vh, style!.blur, "content");
      frame.floor = frame.gain = hasContent ? 1 : 0;
      // Paint synchronously so that the first frame cannot flash the destination.
      waveFront(initialProgress(), sourcePt!, geom!.vw, geom!.vh, style!, focusPt!, front);
      renderer.render(front, style!, rimLumps(0, geom!.vw, geom!.vh, style!.cornerRadius, style!.rimPulse), dots, frame);
      if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: "instant" });
      canvas.addEventListener("webglcontextlost", finish);
      window.addEventListener("resize", resize, { passive: true });
      if (hasContent && destination?.live) finishEntrances(destination);
      if (hasContent && destination && canCapture()) {
        const settle = () => {
          if (!canCapture()) {
            window.clearTimeout(deadlineTimer);
            observer?.disconnect();
          } else if (destinationCapturedOnce) {
            destinationDirty = true;
          } else if (destination.isSettled?.(destination.root) ?? true) {
            cancelAnimationFrame(settleRaf);
            settleRaf = requestAnimationFrame(captureWhenSettled);
          }
        };
        observer = new MutationObserver(settle);
        observer.observe(destination.root, { subtree: true, childList: true });
        settle();
        deadlineTimer = window.setTimeout(captureWhenSettled, destinationCaptureDeadlineMs);
      }
      safetyTimer = window.setTimeout(finish, Math.ceil(milestones!.total * 1000) + 2500);
      raf = requestAnimationFrame(tick);
    } catch {
      finish();
    }
    return dispose;
  }

  return { captureViewportSnapshot, createLoginWaveStyle, computeWaveMilestones, play };
}
