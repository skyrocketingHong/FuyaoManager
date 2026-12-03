const radians = Math.PI / 180;
const bankSegments = 48;
export const snowbankHeight = 28;
const interactive = [
  "button", "a", "input", "textarea", "select", "label", "summary", "iframe", "canvas", "video",
  "[tabindex]:not([tabindex='-1'])", "[draggable=true]", "[contenteditable]:not([contenteditable=false])",
  ...["button", "link", "checkbox", "radio", "switch", "slider", "spinbutton", "combobox", "menuitem", "option",
    "tab", "textbox", "treeitem", "gridcell", "dialog"].map(role => `[role=${role}]`),
].join(",");

function random(min: number, max: number) {
  return min + Math.random() * (max - min);
}

export function makeCrystal() {
  const kind = Math.floor(random(0, 3));
  const diameter = 7 + 33 * Math.random() ** 1.5;
  const needle = kind === 0;
  const plate = kind === 2;
  // Two or three tiers remain legible at small sizes. Larger dendrites carry one secondary fork.
  const tiers = needle ? 2 : plate ? 2 : diameter < 16 ? 3 : 4;
  const tip = needle ? 10.7 : 10;
  let arm = `M0 0L-.24 -3.6L0 -${tip}L.24 -3.6Z`;
  for (let i = 0; i < tiers; i++) {
    const y = -(2.7 + i * (5.8 / tiers));
    const span = (needle ? random(1.3, 2.3) : random(2.0, 3.0)) * (1 - i / tiers * .32);
    const lift = span * (needle ? 1.05 : .81);
    for (const side of [-1, 1]) {
      arm += `M0 ${y}l${side * span} -${lift}`;
      if (kind === 1 && diameter >= 16 && i < 2) {
        arm += `M${side * span * .62} ${y - lift * .62}l${side * .18} -1.25`;
      }
    }
  }
  if (plate) arm += "M0 -4.8L1.4 -7.6L0 -10L-1.4 -7.6ZM0 0L.95 -1.65H-.95Z";
  const depth = Math.min(1, (diameter - 7) / 33);
  const sheen = diameter >= 17 ? {
    angle: Math.floor(random(0, 6)) * 60,
    duration: random(7.4, 13.6),
    delay: -random(0, 13.6),
  } : undefined;
  return { arm, diameter, sheen, speed: 24 + depth * 17 + random(0, 10), ink: .63 + .35 * Math.sqrt(depth),
    weight: needle ? .91 : plate ? .68 : .81 };
}

export function makeSnowfield(width: number) {
  const count = Math.max(24, Math.min(80, Math.round(width / 24)));
  return Array.from({ length: count }, makeCrystal);
}

function snowbankPath(levels: readonly number[]) {
  const end = levels.length - 1;
  const step = 360 / end;
  let path = `M0 ${snowbankHeight} V${snowbankHeight - levels[0]}`;
  for (let i = 0; i < end; i++) {
    const y = snowbankHeight - levels[i], nextY = snowbankHeight - levels[i + 1];
    path += ` Q${(i * step).toFixed(2)} ${y.toFixed(2)} ${((i + .5) * step).toFixed(2)} ${((y + nextY) / 2).toFixed(2)}`;
  }
  return `${path} T360 ${(snowbankHeight - levels[end]).toFixed(2)} V${snowbankHeight} Z`;
}

export function startSnowfall(
  layer: HTMLDivElement, ridge: SVGPathElement, crystals: readonly ReturnType<typeof makeCrystal>[],
) {
  const doc = layer.ownerDocument;
  const view = doc.defaultView;
  if (!view) return;
  const particles = Array.from(layer.querySelectorAll<SVGSVGElement>(".platform-snow-crystal"));
  const levels = Array<number>(bankSegments).fill(0);
  ridge.setAttribute("d", snowbankPath(levels));
  const phase = random(0, Math.PI * 2);
  const capacities = levels.map((_, i) => {
    const location = i / (bankSegments - 1) * Math.PI * 2;
    return 19 + 4 * Math.sin(location + phase) + 3 * Math.cos(location * 3 - phase);
  });
  let paused = false;
  const bankIndex = (x: number) =>
    Math.max(0, Math.min(bankSegments - 1, Math.round(x / Math.max(1, layer.clientWidth) * (bankSegments - 1))));
  const deposit = (index: number, diameter: number) => {
    for (let i = Math.max(0, index - 2); i <= Math.min(levels.length - 1, index + 2); i++) {
      const weight = [1, .52, .15][Math.abs(i - index)];
      levels[i] += (.5 + diameter / 32) * weight * (1 - levels[i] / capacities[i]);
    }
    ridge.setAttribute("d", snowbankPath(levels));
  };
  const syncBank = () => {
    layer.toggleAttribute("data-snow-paused", Boolean(paused || doc.hidden));
    for (const transition of ridge.getAnimations?.() ?? []) {
      if (paused || doc.hidden) transition.pause(); else transition.play();
    }
  };
  syncBank();
  if (typeof view.Element.prototype.animate !== "function") {
    layer.dataset.snowFallback = "";
    const onLanded = (event: AnimationEvent) => {
      if (paused || doc.hidden) return;
      const index = particles.indexOf(event.target as SVGSVGElement);
      if (index >= 0) {
        const lane = parseFloat(particles[index].style.left) / 100 * layer.clientWidth;
        const landing = bankIndex(lane + 12 + crystals[index].diameter / 2);
        deposit(landing, crystals[index].diameter);
        particles[index].style.setProperty("--snow-depth", `${levels[landing]}px`);
      }
    };
    const sync = () => {
      syncBank();
      for (const flake of particles) flake.style.animationPlayState = paused || doc.hidden ? "paused" : "running";
    };
    particles.forEach((flake, index) => {
      flake.style.left = `${random(0, 98)}%`;
      const duration = Math.max(1, layer.clientHeight / crystals[index].speed);
      flake.style.animationDuration = `${duration}s`;
      flake.style.animationDelay = `${-random(0, duration)}s`;
    });
    sync();
    layer.addEventListener("animationiteration", onLanded);
    doc.addEventListener("visibilitychange", sync);
    return { stop() {
      delete layer.dataset.snowFallback;
      layer.removeEventListener("animationiteration", onLanded);
      doc.removeEventListener("visibilitychange", sync);
    }, setPaused(value: boolean) { paused = value; sync(); } };
  }
  const animations = new Map<SVGSVGElement, Animation>();
  const settling = new Set<SVGSVGElement>();
  let drag: { index: number; pointerId: number; offsetX: number; offsetY: number; angle: number; x: number; y: number } | undefined;

  function animate(flake: SVGSVGElement, frames: Keyframe[], duration: number, finished: () => void) {
    const previous = animations.get(flake);
    if (previous) { previous.onfinish = null; previous.cancel(); }
    const animation = flake.animate(frames, { duration, fill: "forwards" });
    animations.set(flake, animation);
    if (paused || doc.hidden) animation.pause();
    animation.onfinish = finished;
  }

  const fall = (index: number, x: number, y: number, angle = random(-30, 30)) => {
    const flake = particles[index];
    const { diameter, speed } = crystals[index];
    const drift = random(-16, 16);
    const landing = bankIndex(x + drift + diameter / 2);
    // The SVG arms reach about 90% of the box height. Place those tips on the ridge.
    const floor = layer.clientHeight - levels[landing] - .9 * diameter;
    const travel = Math.max(0, floor - y);
    const tilt = random(-36, 36);
    const duration = Math.max(50, 1000 * travel / speed);
    const period = random(4.6, 7.8);
    const cycles = Math.min(6, duration / (period * 1000));
    const swing = Math.min(diameter * .44, travel * .05);
    const phase = random(0, Math.PI * 2);
    const startWave = Math.sin(phase);
    const finalWave = Math.sin(phase + cycles * 2 * Math.PI);
    const samples = Math.max(3, Math.ceil(cycles * 10) + 1);
    const keys = Array.from({ length: samples }, (_, i) => {
      const p = i / (samples - 1);
      const wave = Math.sin(phase + p * cycles * 2 * Math.PI);
      // Subtract the line between the endpoints so dragging and snowbank contact stay continuous.
      const flutter = wave - (startWave + (finalWave - startWave) * p);
      const nextX = x + drift * p + swing * flutter;
      const nextAngle = angle + tilt * p + flutter * Math.min(10, travel * .04);
      return { transform: `translate3d(${nextX}px,${y + travel * p}px,0) rotate(${nextAngle}deg)` };
    });
    animate(flake, keys, duration, () => {
      const endX = x + drift, endY = y + travel, rotation = angle + tilt;
      const contact = bankIndex(endX + diameter / 2);
      // A resized viewport may put the surface below the original landing point.
      if (endY + 1 < layer.clientHeight - levels[contact] - .9 * diameter) {
        fall(index, endX, endY, rotation);
        return;
      }
      settling.add(flake);
      deposit(contact, diameter);
      const settle = (fraction: number, scale: number) =>
        `translate3d(${endX + drift * .08 * fraction}px,${endY + diameter * .30 * fraction}px,0) rotate(${rotation + tilt * .12 * fraction}deg) scale(${scale})`;
      animate(flake, [
        { transform: keys[keys.length - 1].transform, opacity: 1, easing: "ease-out" },
        { offset: .42, transform: settle(.7, .90), opacity: .70, easing: "ease-in-out" },
        { transform: settle(1, .72), opacity: 0 },
      ], 460 + diameter * 5, () => {
        settling.delete(flake);
        fall(index, random(0, Math.max(1, layer.clientWidth - diameter)), -diameter);
      });
    });
  };
  particles.forEach((_, index) => fall(index, random(0, Math.max(0, layer.clientWidth - crystals[index].diameter)), random(-crystals[index].diameter, layer.clientHeight * .88)));

  const release = () => {
    if (!drag) return;
    const { index, x, y, angle } = drag;
    drag = undefined;
    particles[index].style.removeProperty("transform");
    fall(index, x, y, angle);
  };
  const down = (event: PointerEvent) => {
    if (paused || doc.hidden || drag || event.pointerType !== "mouse" || event.button !== 0 || !event.isPrimary ||
      !(event.target instanceof view.Element) || event.target.closest(interactive)) return;
    for (let index = particles.length - 1; index >= 0; index--) {
      const flake = particles[index];
      if (settling.has(flake)) continue;
      const box = flake.getBoundingClientRect();
      if (box.width === 0 || event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) continue;
      const transform = new view.DOMMatrixReadOnly(view.getComputedStyle(flake).transform);
      const angle = Math.atan2(transform.b, transform.a) / radians;
      const x = transform.e, y = transform.f;
      flake.style.transform = transform.toString();
      const animation = animations.get(flake);
      if (animation) {
        animation.onfinish = null;
        animation.cancel();
        animations.delete(flake);
      }
      drag = { index, pointerId: event.pointerId, offsetX: event.clientX - x, offsetY: event.clientY - y, angle, x, y };
      return;
    }
  };
  const move = (event: PointerEvent) => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (!(event.buttons & 1)) { release(); return; }
    drag.x = event.clientX - drag.offsetX;
    drag.y = event.clientY - drag.offsetY;
    particles[drag.index].style.transform = `translate3d(${drag.x}px,${drag.y}px,0) rotate(${drag.angle}deg)`;
  };
  const end = (event: PointerEvent) => { if (event.pointerId === drag?.pointerId) release(); };
  const syncVisibility = () => {
    syncBank();
    if (paused || doc.hidden) release();
    for (const animation of animations.values()) {
      if (paused || doc.hidden) animation.pause();
      else animation.play();
    }
  };
  doc.addEventListener("visibilitychange", syncVisibility);
  doc.addEventListener("pointerdown", down, { passive: true });
  doc.addEventListener("pointermove", move, { passive: true });
  doc.addEventListener("pointerup", end, { passive: true });
  doc.addEventListener("pointercancel", end, { passive: true });
  view.addEventListener("blur", release);
  const stop = () => {
    doc.removeEventListener("visibilitychange", syncVisibility);
    doc.removeEventListener("pointerdown", down);
    doc.removeEventListener("pointermove", move);
    doc.removeEventListener("pointerup", end);
    doc.removeEventListener("pointercancel", end);
    view.removeEventListener("blur", release);
    for (const animation of animations.values()) {
      animation.onfinish = null;
      animation.cancel();
    }
  };
  return { stop, setPaused(value: boolean) {
    if (value === paused) return;
    paused = value;
    syncVisibility();
  } };
}
