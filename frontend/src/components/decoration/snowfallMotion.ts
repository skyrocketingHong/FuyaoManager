const radians = Math.PI / 180;
const bankSegments = 36;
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
  let arm = "M0 0V-10";
  const forks = kind === 0 ? 2 : kind === 1 ? 3 : 4;
  for (let j = 0; j < forks; j++) {
    const base = -(2 + (j + .4) * 6 / forks);
    const width = random(1, kind === 1 ? 2.1 : 3.2);
    arm += `M0 ${base}l${width} ${-width}m${-width} ${width}l${-width} ${-width}`;
  }
  if (kind === 2) arm += "M0 -6l1.3 -1.8L0 -10l-1.3 2.2Z";
  return { arm, diameter: 7 + 33 * Math.random() ** 1.5, speed: random(28, 51) };
}

export function makeSnowfield(width: number) {
  const count = Math.max(24, Math.min(80, Math.round(width / 24)));
  return Array.from({ length: count }, makeCrystal);
}

function snowbankPath(levels: readonly number[]) {
  const point = (i: number) => [i * 360 / (levels.length - 1), 20 - levels[i]];
  let path = "M0 20";
  for (let i = 0; i < levels.length - 1; i++) {
    const [x, y] = point(i), [nextX, nextY] = point(i + 1);
    path += ` Q${x} ${y} ${(x + nextX) / 2} ${(y + nextY) / 2}`;
  }
  return `${path} T360 ${point(levels.length - 1)[1]} V20 Z`;
}

export function startSnowfall(
  layer: HTMLDivElement, ridge: SVGPathElement, crystals: readonly ReturnType<typeof makeCrystal>[],
) {
  const doc = layer.ownerDocument;
  const view = doc.defaultView;
  if (!view) return;
  const particles = Array.from(layer.querySelectorAll<SVGSVGElement>(".platform-snow-crystal"));
  if (typeof view.Element.prototype.animate !== "function") {
    layer.dataset.snowFallback = "";
    particles.forEach((flake, index) => {
      flake.style.left = `${random(0, 98)}%`;
      const duration = Math.max(1, layer.clientHeight / crystals[index].speed);
      flake.style.animationDuration = `${duration}s`;
      flake.style.animationDelay = `${-random(0, duration)}s`;
    });
    return { stop() { delete layer.dataset.snowFallback; }, setPaused(value: boolean) {
      for (const flake of particles) flake.style.animationPlayState = value ? "paused" : "running";
    } };
  }
  const animations = new Map<SVGSVGElement, Animation>();
  const levels = Array<number>(bankSegments).fill(0);
  let paused = false;
  let drag: { index: number; pointerId: number; offsetX: number; offsetY: number; angle: number; x: number; y: number } | undefined;

  const bankIndex = (x: number) =>
    Math.max(0, Math.min(bankSegments - 1, Math.round(x / Math.max(1, layer.clientWidth) * (bankSegments - 1))));
  const deposit = (index: number) => {
    for (let i = Math.max(0, index - 1); i <= Math.min(levels.length - 1, index + 1); i++) {
      levels[i] = Math.min(17, levels[i] + (index === i ? 1.05 : .28));
    }
    ridge.setAttribute("d", snowbankPath(levels));
  };

  const fall = (index: number, x: number, y: number, angle = random(-30, 30)) => {
    const flake = particles[index];
    const { diameter, speed } = crystals[index];
    const drift = random(-16, 16);
    const landing = bankIndex(x + drift + diameter / 2);
    const floor = layer.clientHeight - levels[landing] - diameter;
    const travel = Math.max(1, floor - y);
    const tilt = random(-36, 36);
    const keys = Array.from({ length: 5 }, (_, i) => {
      const progress = i / 4;
      const nextX = x + drift * progress + Math.sin(progress * 2 * Math.PI) * 7;
      return { transform: `translate3d(${nextX}px,${y + travel * progress}px,0) rotate(${angle + tilt * progress}deg)` };
    });
    const animation = flake.animate(keys, { duration: Math.max(50, 1000 * travel / speed), fill: "forwards" });
    animations.set(flake, animation);
    if (paused || doc.hidden) animation.pause();
    animation.onfinish = () => {
      deposit(landing);
      animation.cancel();
      fall(index, random(0, Math.max(1, layer.clientWidth - diameter)), -diameter);
    };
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
