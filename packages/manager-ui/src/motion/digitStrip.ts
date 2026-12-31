import { numberDuration, type Cell } from "./numberMotion";

// One observation per visible reading, shared by clocks, counters and charts.
const observed = new Map<Element, (visible: boolean) => void>();
let observer: IntersectionObserver | undefined;
export function observeReading(element: Element, notify: (visible: boolean) => void) {
  if (typeof IntersectionObserver !== "function") return () => {};
  observer ??= new IntersectionObserver(entries => {
    for (const entry of entries) observed.get(entry.target)?.(entry.isIntersecting);
  });
  observed.set(element, notify);
  observer.observe(element);
  return () => {
    observer?.unobserve(element);
    observed.delete(element);
    if (!observed.size) { observer?.disconnect(); observer = undefined; }
  };
}

function span(name: string) {
  const node = document.createElement("span");
  node.className = name;
  return node;
}

type Wheel = {
  node: HTMLElement; character: string; value?: number; animations: Animation[];
  faces?: HTMLElement[]; strip?: HTMLElement; travel?: { from: number; to: number; animation: Animation };
};
const wrap = (n: number) => (n % 10 + 10) % 10;

// Only the visual row is imperative. React owns the live text used by assistive technology.
export function digitStrip(row: HTMLElement, flip: boolean, duration = numberDuration(flip ? "flip" : "odometer")) {
  const wheels = new Map<string, Wheel>();
  let spare: Wheel | undefined;
  let previous: number | undefined;
  function stop(w: Wheel) {
    for (const animation of w.animations) { animation.onfinish = null; animation.cancel(); }
    w.animations.length = 0;
    w.travel = undefined;
    if (w.faces) {
      w.faces[0].textContent = w.faces[1].textContent = w.character;
      w.faces[2].hidden = w.faces[3].hidden = true;
    } else w.node.textContent = w.character;
  }
  function animate(w: Wheel, node: HTMLElement, frames: Keyframe[], timing: KeyframeAnimationOptions) {
    const animation = node.animate(frames, timing);
    w.animations.push(animation);
    const time = document.timeline?.currentTime;
    if (typeof time === "number") animation.startTime = time;
    return animation;
  }
  function update(cells: Cell[], value: number, digits: string[], enabled: boolean) {
    const motion = enabled && previous !== undefined && Number.isFinite(previous) && Number.isFinite(value);
    const direction = value < (previous ?? value) ? -1 : 1;
    previous = value;
    const active = new Set(cells.map(c => c.key));
    for (const [key, wheel] of wheels) {
      if (active.has(key)) continue;
      stop(wheel);
      wheel.node.remove();
      wheels.delete(key);
      if (wheel.value !== undefined) spare = wheel;
    }
    let anchor = row.firstElementChild;
    const lowest = Math.min(0, ...cells.map(c => c.place ?? 0));
    for (const cell of cells) {
      let wheel = wheels.get(cell.key);
      const entering = !wheel;
      if (!wheel) {
        if (cell.digit !== undefined && spare) { wheel = spare; spare = undefined; }
        else wheel = { node: span("mn-cell"), character: "", animations: [] };
        if (flip && cell.digit !== undefined && !wheel.faces) {
          const card = span("mn-card");
          wheel.faces = ["mn-top", "mn-bottom", "mn-top mn-leaf", "mn-bottom mn-leaf"].map(c => span("mn-half " + c));
          card.append(...wheel.faces);
          wheel.node.append(card);
        }
        wheels.set(cell.key, wheel);
      }
      const w = wheel;
      w.node.toggleAttribute("data-numeric", cell.digit !== undefined);
      if (w.node !== anchor) row.insertBefore(w.node, anchor);
      anchor = w.node.nextElementSibling;
      if (!entering && w.character === cell.text && motion) continue;
      const old = w.character;
      const last = w.travel;
      const from = last ? last.from + (last.to - last.from) * (last.animation.effect?.getComputedTiming().progress ?? 0) : w.value;
      w.value = cell.digit;
      w.character = cell.text;
      stop(w);
      if (!motion || cell.digit === undefined) continue;
      const delay = last ? 0 : Math.min(500, ((cell.place ?? 0) - lowest) * 45);
      if (entering) {
        animate(w, w.node, [{ opacity: 0, transform: "scaleX(0)" }, { opacity: 1, transform: "scaleX(1)" }],
          { duration: 260, easing: "ease-out", fill: "both", delay });
      } else if (w.faces) {
        const [, bottom, upperLeaf, lowerLeaf] = w.faces;
        bottom.textContent = upperLeaf.textContent = old;
        lowerLeaf.textContent = cell.text;
        upperLeaf.hidden = lowerLeaf.hidden = false;
        const fold = (angle: number) => ({ transform: `perspective(300px) rotateX(${angle}deg)`, opacity: 1 - Math.abs(angle) / 175 });
        const half = duration / 2;
        animate(w, upperLeaf, [fold(0), fold(-90)], { duration: half, easing: "ease-in", fill: "both" });
        animate(w, lowerLeaf, [fold(90), fold(0)], { duration: half, delay: half, easing: "ease-out", fill: "both" });
      } else if (from !== undefined) {
        const to = from + direction * wrap(direction * (cell.digit - from));
        const first = Math.floor(Math.min(from, to)) - 1;
        const strip = w.strip ??= span("mn-strip");
        strip.textContent = Array.from({ length: Math.ceil(Math.max(from, to)) - first + 2 },
          (_, i) => digits[wrap(first + i)]).join("\n");
        w.node.replaceChildren(strip);
        const translate = (n: number) => ({ transform: `translateY(${first - n}em)` });
        const animation = animate(w, strip, [translate(from), translate(to)],
          { duration, delay, fill: "both", easing: "cubic-bezier(.2,0,0,1)" });
        w.travel = { from, to, animation };
      }
      const tail = w.animations.at(-1);
      if (tail) tail.onfinish = () => { if (w.animations.includes(tail)) stop(w); };
    }
  }
  const settle = () => { for (const w of wheels.values()) if (w.animations.length) stop(w); };
  return { update, settle, destroy() { settle(); wheels.clear(); row.replaceChildren(); } };
}
