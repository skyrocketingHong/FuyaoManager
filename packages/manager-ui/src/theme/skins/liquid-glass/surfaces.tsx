import { glassNames, hex, readGlass } from "./profile";
import { isLensSupported, liquidGlass } from "./glasswork/lens.js";
import { adapt, luma, pickInk, sampler, tintFloor } from "./glasswork/adapt.js";
import { createScene, SCENES } from "./glasswork/wallpapers.js";
import { createRefraction } from "./glasswork/refract.js";

export function GlassBackdrop() {
  return (
    <div className="glass-scene" aria-hidden="true">
      <canvas hidden />
      <canvas hidden />
    </div>
  );
}
// Keep attribution inside self-contained HTML archives after JS minification.
const glassworkNotice = `MIT License

Copyright (c) 2026 Kubai087

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`;
export function GlassRail() {
  return (
    <svg width="84%" height="1" className="glass-rail" aria-hidden="true" focusable="false">
      <metadata>{glassworkNotice}</metadata>
    </svg>
  );
}

// Only surfaces that float independently need a sample, a lens and pointer light.
// The host wraps its toolbar and masthead together. The console has just a toolbar.
const chrome = ".sidebar-panel,.app-topbar-region,.shell-main > .topbar";
const floating = ".auth-card,.login-form-panel,.glass-preview-panel,.workspace-widget-card,.ant-card-hoverable";
const popups =
  ".ant-popover-container,.ant-modal-container,.ant-drawer-section,.ant-select-dropdown,.ant-dropdown-menu,.ant-picker-panel-container";
const plates = [chrome, floating, popups].join(",");
const excluded =
  "[inert],.safety-action,.ant-btn-dangerous,.ant-btn-color-danger,[data-safety],.topbar-stops,.panel--control,.panel--media,.panel--map,.ui-immersive,.ui-overlay";
const extra = ".ant-btn-primary,.ant-segmented-thumb,.sidebar-selection";
const interactive = plates + ",.ant-btn,.ant-segmented-item";
const owned = (node: Element, root: HTMLElement) => node.closest("[data-ui-skin]") === root;
const eligible = (node: Element, root: HTMLElement) =>
  owned(node, root) && !node.closest(excluded) && !node.matches(":disabled,[aria-disabled=true],.ant-btn-loading");
const put = (el: HTMLElement, name: string, value: string | number) => {
  if (el.style.getPropertyValue(name) !== String(value)) el.style.setProperty(name, String(value));
};
type Region = {
  x: number;
  y: number;
  w: number;
  h: number;
  radius: number;
  rim: number;
  edge: number;
  power: number;
  blur: number;
  saturate: number;
  contrast: number;
  brightness: number;
  keep: number;
  dispersion: number;
};
type Plate = { lens?: ReturnType<typeof liquidGlass>; ink?: string };

// One lifecycle per scope. Sandboxed documents have no scene unless their own
// host explicitly mounted one. Never walk into another skin or capture the page.
// Keep the shader programs and scene clock while an editor changes tint,
// refraction or lighting. Resize and visibility are owned by the scene.
function sceneCache() {
  let cached: ReturnType<typeof createScene> = null;
  let rate = 0,
    scale = 0;
  function clear() {
    cached?.destroy();
    cached = null;
  }
  function get(canvas: HTMLCanvasElement, fps: number, density: number) {
    if (cached?.canvas !== canvas || rate !== fps || scale !== density) clear();
    rate = fps;
    scale = density;
    return (cached ??= createScene(canvas, fps, density));
  }
  return { get, clear };
}

export function mountGlass(root: HTMLElement) {
  const scenes = sceneCache();
  let signature = "";
  let field: HTMLElement | undefined;
  let stop: (() => void) | undefined;
  const media = [
    "(prefers-reduced-motion: reduce)",
    "(prefers-reduced-transparency: reduce)",
    "(forced-colors: active)",
    "(prefers-contrast: more)",
  ].map((query) => window.matchMedia?.(query));
  const refresh = () => {
    const next = [...root.querySelectorAll<HTMLElement>(".glass-scene")].find(
      (el) => owned(el, root) && el.children.length === 2,
    );
    const shell = next?.parentElement;
    const key = [
      root.classList.contains("dark"),
      root.dataset.uiEffects,
      root.hasAttribute("data-ui-reduced-motion"),
      shell?.hasAttribute("data-background"),
      shell?.hasAttribute("data-motion-paused"),
      shell?.hasAttribute("data-signals-paused"),
      ...media.map((m) => m?.matches),
      ...glassNames.map((name) => root.style.getPropertyValue(name)),
    ].join("|");
    if (key === signature && field === next) return;
    signature = key;
    stop?.();
    if (next !== field) scenes.clear();
    field = next;
    stop = render(
      root,
      field,
      media.map((m) => !!m?.matches),
      scenes,
    );
  };
  const observer = new MutationObserver((records) => {
    if (
      records.some(
        (r) =>
          r.type === "attributes" ||
          (field && !field.isConnected) ||
          [...r.addedNodes].some(
            (node) =>
              node instanceof Element && (node.matches(".glass-scene") || node.querySelector(".glass-scene")),
          ),
      )
    )
      refresh();
  });
  const attrs = new MutationObserver(refresh);
  attrs.observe(root, {
    attributes: true,
    attributeFilter: ["style", "class", "data-ui-effects", "data-ui-reduced-motion"],
  });
  observer.observe(root, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["data-background", "data-motion-paused", "data-signals-paused"],
  });
  for (const m of media) m?.addEventListener("change", refresh);
  refresh();
  return () => {
    observer.disconnect();
    attrs.disconnect();
    for (const m of media) m?.removeEventListener("change", refresh);
    stop?.();
    scenes.clear();
  };
}

function usableTint(value: number, dark: boolean) {
  const level = luma([value >> 16, (value >> 8) & 255, value & 255]);
  return dark && level > 0.32 ? "#111929" : !dark && level < 0.72 ? "#f5f9ff" : hex(value);
}

function render(
  root: HTMLElement,
  field: HTMLElement | undefined,
  [reduced, opaque, forced, contrast]: boolean[],
  scenes: ReturnType<typeof sceneCache>,
) {
  const config = readGlass(
    Object.fromEntries(glassNames.map((name) => [name, root.style.getPropertyValue(name).trim()])),
  );
  const { optics, scene, motion, lightSource, quality, reading } = config;
  const shell = field?.parentElement;
  const dark = root.classList.contains("dark");
  const login = shell?.matches(".login-page,.auth-screen");
  const css =
    typeof CSS !== "undefined" &&
    (CSS.supports?.("backdrop-filter", "blur(1px)") || CSS.supports?.("-webkit-backdrop-filter", "blur(1px)"));
  const highContrast = !!(reading.highContrast || contrast);
  const solid = !!(!css || opaque || forced || reading.opaque || highContrast);
  const still =
    reduced ||
    forced ||
    root.hasAttribute("data-ui-reduced-motion") ||
    root.dataset.uiEffects === "static" ||
    !!reading.reduced ||
    !!shell?.matches("[data-motion-paused],[data-signals-paused]") ||
    !!(login && !motion.loginMotion);
  const economy =
    quality.quality === 1 ||
    root.dataset.uiEffects === "light" ||
    !!(quality.adaptive && navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2);
  const enhanced = !still && !economy && root.dataset.uiEffects === "enhanced";
  const hardware = !!quality.hardware && !solid && !still && !economy && typeof ResizeObserver !== "undefined";
  const svg = hardware && !!optics.lens && isLensSupported();
  const wallpaper = login && scene.login !== 7 ? scene.login : scene.wallpaper;
  const [canvas, composite] = field?.querySelectorAll("canvas") ?? [];
  const active = !!field && !shell?.hasAttribute("data-background") && wallpaper > 0 && !forced;
  const base = config[dark ? "dark" : "light"];
  const vars: Record<string, string | number> = {
    tint: usableTint(base.tint, dark),
    blur: base.blur + "px",
    sat: base.saturation / 100,
    contrast: base.contrast / 100,
    brightness: base.brightness / 100,
    rim: base.rimLight / 100,
    bevel: base.bevel / 100,
    shadow: base.shadow / 100,
    angle: lightSource.angle + "deg",
    width: lightSource.width + "px",
    reflect: lightSource.reflection / 100,
    depth: lightSource.depth + "px",
    spread: lightSource.spread + "px",
    lag: lightSource.lag + "ms",
    transmission: lightSource.transmission + "%",
    radius: optics.autoRadius ? "var(--radius-lg)" : optics.radius + "px",
    smoothing: optics.smoothing / 100,
    press: 1 + motion.press / 100,
    stretch: 1 + motion.stretch / 100,
    spring: 1 + motion.bounce / 150,
    pace: 100 / motion.pace,
    nav: motion.navigation + "ms",
    capsule: motion.capsule + "ms",
    popup: motion.popup + "ms",
    page: motion.page + "ms",
    travel: motion.travel + "px",
    stagger: motion.stagger + "ms",
    ambient:
      scene.colorMode === 2
        ? hex(scene.color)
        : scene.colorMode === 1
          ? "var(--primary-fill)"
          : dark
            ? "#334c8e"
            : "#9fdcff",
    exposure: scene.exposure / 100,
    softness: scene.softness + "px",
    intensity: scene.intensity / 100,
  };
  for (const [key, value] of Object.entries(config.layers)) vars["layer-" + key] = value / 100;
  for (const [key, value] of Object.entries(vars)) put(root, "--lg-" + key, value);
  put(root, "--selection-duration", (motion.navigation * 100) / motion.pace);
  put(root, "--selection-stretch", motion.stretch / 20);
  root.toggleAttribute("data-glass-solid", solid);
  root.toggleAttribute("data-glass-contrast", highContrast);
  root.toggleAttribute("data-glass-still", still);
  root.toggleAttribute("data-number-static", !motion.numbers);
  root.toggleAttribute("data-progress-static", !motion.progress);
  root.toggleAttribute("data-glass-plain", !active);
  const fallback = solid ? "solid" : "css";
  let backend = "";
  const report = (kind: string) => {
    const status = [
      kind,
      still ? "static" : economy || throttled ? "light" : root.dataset.uiEffects,
      !!animation,
      !!quality.hardware,
      solid,
      !!optics.lens,
      !!wallpaper,
    ].join("/");
    if (backend === status) return;
    backend = status;
    root.dataset.glassRender = status;
    root.dispatchEvent(new CustomEvent("glassrender", { detail: status, bubbles: true }));
  };
  const selector = optics.all && !economy ? plates + "," + extra : plates;
  const states = new Map<HTMLElement, Plate>();
  let regions: Region[] = [];
  let animation: ReturnType<typeof createScene> = null;
  let gpu: ReturnType<typeof createRefraction> = null;
  let reader: ReturnType<typeof sampler> | undefined;
  let throttled = false,
    raf = 0,
    lastSample = -Infinity,
    start = 0,
    frames = 0;
  const dispose = (node: HTMLElement, plate: Plate) => {
    resize?.unobserve(node);
    plate.lens?.destroy();
    for (const key of ["--lg-base", "--lg-alpha", "--lg-keep"]) node.style.removeProperty(key);
    delete node.dataset.glassGpu;
    delete node.dataset.glassInk;
    states.delete(node);
  };
  const stopGpu = () => {
    gpu?.destroy();
    gpu = null;
    if (composite) composite.hidden = true;
    for (const node of states.keys()) delete node.dataset.glassGpu;
  };
  const stopScene = () => {
    stopGpu();
    scenes.clear();
    animation = null;
    if (canvas) canvas.hidden = true;
    reader?.clear();
    report(fallback);
  };

  function measure() {
    raf = 0;
    if (document.hidden) return;
    if (hovered && (!hovered.isConnected || !eligible(hovered, root))) release();
    const bounds = canvas?.getBoundingClientRect();
    const nodes = new Map<HTMLElement, DOMRect>();
    for (const node of root.querySelectorAll<HTMLElement>(selector)) {
      if (!eligible(node, root)) continue;
      const parent = node.parentElement?.closest(plates);
      if (parent && owned(parent, root) && !node.matches(popups)) continue;
      const box = node.getBoundingClientRect();
      if (
        box.width < 30 ||
        box.height < 24 ||
        box.bottom < 0 ||
        box.right < 0 ||
        box.top > innerHeight ||
        box.left > innerWidth
      )
        continue;
      nodes.set(node, box);
      if (nodes.size >= 32) break;
    }
    for (const [node, plate] of states) if (!nodes.has(node)) dispose(node, plate);
    regions = [];
    let lenses = 0;
    for (const [node, box] of nodes) {
      let plate = states.get(node);
      if (!plate) {
        plate = {};
        states.set(node, plate);
        resize?.observe(node);
      }
      const geometry = { x: box.x - (bounds?.x ?? 0), y: box.y - (bounds?.y ?? 0), w: box.width, h: box.height };
      const sample = node.matches(popups) ? null : reader?.sample(geometry);
      const ink = solid
        ? dark
          ? "light"
          : "dark"
        : reading.ink === 2
          ? "dark"
          : reading.ink === 3
            ? "light"
            : reading.ink === 1 && sample
              ? pickInk(sample.luminance, plate.ink, reading.threshold / 100)
              : dark
                ? "light"
                : "dark";
      plate.ink = ink;
      const material = config[ink === "light" ? "dark" : "light"];
      const tone = sample ? adapt(sample, ink) : { density: 1, saturate: 1 };
      const density = reading.autoDensity ? tone.density : reading.density / 100;
      const amount = ((material.thin + (material.dense - material.thin) * density) * material.opacity) / 10000;
      const baseColor = usableTint(material.tint, ink === "light");
      const rgb = parseInt(baseColor.slice(1), 16);
      const level = luma([rgb >> 16, (rgb >> 8) & 255, rgb & 255]);
      // A portal or embedded document may cover content the wallpaper sampler
      // cannot see. Keep a reading tint even when the user chooses clear glass.
      const floor = sample ? tintFloor(sample.luminance, sample.texture, ink, level) : 0.68;
      put(node, "--lg-base", baseColor);
      put(node, "--lg-alpha", solid ? 1 : Math.min(1, Math.max(floor, amount)).toFixed(3));
      put(node, "--lg-keep", tone.saturate.toFixed(2));
      if (!node.matches(extra) && node.dataset.glassInk !== ink) node.dataset.glassInk = ink;
      const lens = hardware && !throttled && !!optics.lens && lenses < (enhanced || quality.quality === 3 ? 12 : 6);
      if (svg && lens) {
        const options = {
          rim: optics.rim,
          edge: optics.edge / 100,
          power: optics.power / 100,
          dispersion: optics.dispersion / 100,
        };
        plate.lens ??= liquidGlass(node, options);
        lenses++;
      } else if (plate.lens) {
        plate.lens.destroy();
        plate.lens = undefined;
      }
      const draw = !!gpu && lens && !!sample && regions.length < 8;
      node.toggleAttribute("data-glass-gpu", draw);
      if (draw) {
        const radius = parseFloat(getComputedStyle(node).borderTopLeftRadius) || 0;
        regions.push({
          ...geometry,
          radius,
          rim: Math.min(optics.rim, Math.min(box.width, box.height) / 3.5),
          edge: optics.dynamic && hovered === node ? Math.min(2.5, optics.edge / 85) : optics.edge / 100,
          power: optics.power / 100,
          blur: material.blur,
          saturate: material.saturation / 100,
          contrast: material.contrast / 100,
          brightness: material.brightness / 100,
          keep: tone.saturate,
          dispersion: optics.dispersion / 100,
        });
      }
    }
    if (!gpu || !regions.length)
      report(lenses && [...nodes.keys()].some((n) => n.style.getPropertyValue("--glass-lens")) ? "svg" : fallback);
    if (gpu && composite) {
      composite.hidden = !regions.length;
      if (regions.length) drawGpu();
    }
  }
  function drawGpu() {
    try {
      if (gpu?.draw()) {
        if (regions.length) report("webgl");
        return;
      }
    } catch {
      /* An unavailable texture leaves CSS glass intact. */
    }
    stopGpu();
    report(fallback);
  }
  const schedule = () => {
    if (!raf && typeof requestAnimationFrame !== "undefined" && !document.hidden)
      raf = requestAnimationFrame(measure);
  };
  const frame = () => {
    const now = performance.now();
    if (reader && now - lastSample > 450 && !document.hidden) {
      lastSample = now;
      if (reader.capture(canvas, canvas.clientWidth, canvas.clientHeight)) schedule();
    }
    if (gpu && regions.length) drawGpu();
    if (!quality.adaptive || throttled || scene.paused || still) return;
    if (!start) start = now;
    if (now - start > 1800) {
      if (frames < 18) {
        throttled = true;
        animation?.setPlaying(false);
        stopGpu();
        schedule();
      }
      frames = 0;
      start = now;
    }
    frames++;
  };
  const visibility = () => {
    start = frames = 0;
    if (document.hidden) leave();
    schedule();
  };
  if (active && canvas && quality.hardware && !solid && typeof ResizeObserver !== "undefined") {
    canvas.addEventListener("scenefailed", stopScene);
    canvas.addEventListener("scenedraw", frame);
    composite.addEventListener("webglcontextlost", stopGpu);
    try {
      const fps = economy ? 15 : [enhanced ? 60 : 30, 15, 30, 60][quality.fps];
      animation = scenes.get(canvas, fps, economy || root !== document.documentElement ? 0.5 : 1);
      if (animation) {
        animation.setMode(Object.keys(SCENES)[wallpaper - 1]);
        animation.setDark(dark, true);
        animation.setSpeed(scene.speed / 100);
        animation.setVisible(true);
        animation.setPlaying(!still && !scene.paused && !!scene.speed);
        reader = sampler();
        if (hardware && optics.lens && !svg) {
          gpu = createRefraction(composite, { source: () => ({ el: canvas }), surfaces: () => regions });
          composite.hidden = true;
        }
      }
    } catch {
      stopScene();
    }
  }
  let hovered: HTMLElement | undefined;
  const release = () => {
    if (!hovered) return;
    hovered.style.removeProperty("--lg-x");
    hovered.style.removeProperty("--lg-y");
    if (optics.dynamic) states.get(hovered)?.lens?.update({ edge: optics.edge / 100 });
    hovered = undefined;
    if (gpu && optics.dynamic) schedule();
  };
  let pointerFrame = 0;
  let latest: PointerEvent | undefined;
  const move = (event: PointerEvent) => {
    latest = event;
    if (!pointerFrame)
      pointerFrame = requestAnimationFrame(() => {
        pointerFrame = 0;
        if (latest) follow(latest);
      });
  };
  const leave = () => {
    latest = undefined;
    release();
  };
  function follow(event: PointerEvent) {
    if (event.pointerType !== "mouse" || !(event.target instanceof Element)) return;
    const node = event.target.closest<HTMLElement>(interactive);
    if (!node?.isConnected || !eligible(node, root) || event.target.closest(excluded)) {
      release();
      return;
    }
    const rect = node.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    if (hovered !== node) {
      release();
      hovered = node;
      if (optics.dynamic) {
        states.get(node)?.lens?.update({ edge: Math.min(2.5, optics.edge / 85) });
        if (gpu) schedule();
      }
    }
    const x = (event.clientX - rect.left) / rect.width,
      y = (event.clientY - rect.top) / rect.height;
    if (lightSource.track) {
      put(node, "--lg-x", (x * 100).toFixed(1) + "%");
      put(node, "--lg-y", (y * 100).toFixed(1) + "%");
    }
    if (enhanced && field && !gpu) {
      put(field, "--lg-shift", (scene.parallax * (event.clientX / innerWidth - 0.5)).toFixed(1) + "px");
    }
  }
  // The first SVG map finishes asynchronously, even over a static background.
  root.addEventListener("glasslensready", schedule);
  const changes = new MutationObserver((records) => {
    if (
      records.some(
        (record) =>
          record.type === "attributes" ||
          [...record.removedNodes, ...record.addedNodes].some(
            (n) => n instanceof HTMLElement && (n.matches(selector) || n.querySelector(selector)),
          ),
      )
    )
      schedule();
  });
  changes.observe(root, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["inert", "disabled", "aria-disabled"],
  });
  const resize = typeof ResizeObserver === "function" ? new ResizeObserver(schedule) : null;
  resize?.observe(root);
  if (!still && !economy) {
    root.addEventListener("pointermove", move, { passive: true });
    root.addEventListener("pointerleave", leave);
  }
  root.addEventListener("scroll", schedule, { capture: true, passive: true });
  document.addEventListener("visibilitychange", visibility);
  report(fallback);
  schedule();
  return () => {
    root.removeEventListener("glasslensready", schedule);
    changes.disconnect();
    resize?.disconnect();
    document.removeEventListener("visibilitychange", visibility);
    root.removeEventListener("scroll", schedule, true);
    root.removeEventListener("pointermove", move);
    root.removeEventListener("pointerleave", leave);
    if (pointerFrame) cancelAnimationFrame(pointerFrame);
    release();
    if (raf) cancelAnimationFrame(raf);
    canvas?.removeEventListener("scenefailed", stopScene);
    canvas?.removeEventListener("scenedraw", frame);
    composite?.removeEventListener("webglcontextlost", stopGpu);
    stopGpu();
    animation?.setVisible(false);
    if (canvas) canvas.hidden = true;
    field?.style.removeProperty("--lg-shift");
    for (const [node, plate] of states) dispose(node, plate);
    for (const key of Object.keys(vars)) root.style.removeProperty("--lg-" + key);
    root.style.removeProperty("--selection-duration");
    root.style.removeProperty("--selection-stretch");
    for (const name of [
      "glass-solid",
      "glass-contrast",
      "glass-still",
      "glass-plain",
      "number-static",
      "progress-static",
      "glass-render",
    ])
      root.removeAttribute("data-" + name);
  };
}
