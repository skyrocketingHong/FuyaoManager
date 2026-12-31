const durations = {
  odometer: 700, "count-up": 1200, slide: 380, pop: 420, "blur-morph": 460, flip: 560, none: 0,
};
export type NumberEffect = keyof typeof durations;

export function numberDuration(effect: NumberEffect, className?: string) {
  return effect === "flip" && className?.split(/\s+/).includes("manager-clock") ? 320 : durations[effect];
}

const stagger = 45;
const outlineDuration = 600;
const clamp = (x: number) => Math.max(0, Math.min(x, 1));
const mix = (a: number, b: number, p: number) => a + (b - a) * p;
const back = (t: number, c: number) => 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2;
const mod = (n: number) => ((n % 10) + 10) % 10;

// Invert the time coordinate of the CSS easing curve once per frame, not per glyph.
function bezier(x1: number, y1: number, x2: number, y2: number) {
  const cubic = (a: number, b: number, t: number) =>
    3 * (1 - t) * t * ((1 - t) * a + t * b) + t ** 3;
  return (x: number) => {
    if (x <= 0 || x >= 1) return clamp(x);
    let lo = 0, hi = 1;
    for (let i = 0; i < 14; i++) {
      const t = (lo + hi) / 2;
      if (cubic(x1, x2, t) < x) lo = t;
      else hi = t;
    }
    return cubic(y1, y2, (lo + hi) / 2);
  };
}
const standard = bezier(.4, 0, .2, 1);
const easeOut = bezier(0, 0, .2, 1);
const fold = bezier(.5, 0, .85, .35);

type Layer = { text: string; alpha: number; y: number; blur: number; scale: number };
type Flap = { top: string; bottom: string; upperAngle: number; lowerAngle: number; closing?: { text: string; angle: number } };
export type Cell = {
  key: string;
  text: string;
  place?: number;
  digit?: number;
  width?: number;
  alpha?: number;
  position?: number;
  layers?: Layer[];
  flap?: Flap;
};
export type NumberFrame = {
  value: number;
  cells: Cell[];
  scale?: number;
  ring?: number;
  precision?: number;
};

export function localizedDigits(format: Intl.NumberFormat) {
  const { locale, numberingSystem } = format.resolvedOptions();
  const decimal = new Intl.NumberFormat(locale, { numberingSystem, useGrouping: false });
  return Array.from({ length: 10 }, (_, i) => decimal.format(i));
}

export function numberCells(value: number, format: Intl.NumberFormat, digits: string[], effect: NumberEffect) {
  if (effect === "count-up" || effect === "none") return [{ key: "number", text: format.format(value) }];
  const parts = format.formatToParts(value);
  const cells: Cell[] = [];
  const occurrences = new Map<string, number>();
  let integer = parts.reduce((n, p) => n + (p.type === "integer" ? [...p.value].length : 0), 0);
  let fraction = 0;
  for (const { type, value: text } of parts) {
    const numeric = type === "integer" || type === "fraction";
    if ((effect === "blur-morph" || effect === "pop") && (numeric || type === "decimal" || type === "group")) {
      const previous = cells.at(-1);
      if (previous?.key === "number") previous.text += text;
      else cells.push({ key: "number", text });
    } else if (numeric) {
      for (const glyph of text) {
        const place = type === "integer" ? --integer : --fraction;
        const digit = digits.indexOf(glyph);
        cells.push({ key: "digit" + place, text: glyph, place, digit: digit < 0 ? undefined : digit });
      }
    } else {
      const index = occurrences.get(type) ?? 0;
      occurrences.set(type, index + 1);
      cells.push({ key: type + (type === "group" ? integer : index), text });
    }
  }
  return cells;
}

// Keep exiting places immediately before their next surviving neighbour.
function align(before: Cell[], after: Cell[]) {
  const from = new Map(before.map(cell => [cell.key, cell]));
  const to = new Map(after.map(cell => [cell.key, cell]));
  const keys = [...to.keys()];
  let next = keys.length;
  for (const { key } of before.slice().reverse()) {
    if (to.has(key)) next = keys.indexOf(key);
    else keys.splice(next, 0, key);
  }
  return keys.map(key => ({ a: from.get(key), b: to.get(key) }));
}

function crossfade(a: Cell, b: Cell, t: number, direction: number, slide: boolean): Layer[] {
  const out = slide ? standard(t / .6) : easeOut(t * 1.5);
  const enter = slide ? standard((t - .2) / .6) : easeOut((t - 1 / 3) * 1.5);
  const travel = slide ? standard(t) : out;
  const layers = a.layers ?? [{ text: a.text, alpha: 1, y: 0, blur: 0, scale: 1 }];
  const existing = layers.find(l => l.text === b.text);
  const blur = slide ? 2 : 6;
  return [
    ...layers.filter(l => l !== existing && l.alpha > .001 && out < 1).map(l => ({
      text: l.text, alpha: l.alpha * (1 - out), y: mix(l.y, -70 * direction, travel),
      blur: mix(l.blur, blur, travel), scale: mix(l.scale, slide ? 1 : .94, travel),
    })),
    {
      text: b.text, alpha: mix(existing?.alpha ?? 0, 1, enter),
      y: mix(existing?.y ?? 70 * direction, 0, slide ? travel : enter),
      blur: mix(existing?.blur ?? blur, 0, slide ? travel : enter),
      scale: mix(existing?.scale ?? (slide ? 1 : 1.06), 1, enter),
    },
  ];
}

function flip(a: Cell, t: number): Flap {
  const prev = a.flap;
  // A partly fallen bottom leaf continues closing while the next top starts.
  const firstHalf = prev && prev.upperAngle > -90;
  const closing = prev && prev.lowerAngle < 90 ? { text: a.text, angle: prev.lowerAngle } : prev?.closing;
  return {
    top: firstHalf ? prev.top : a.text,
    bottom: closing && t >= .5 ? closing.text : prev?.bottom ?? a.text,
    closing: closing && t < .5 ? { ...closing, angle: mix(closing.angle, 0, easeOut(2 * t)) } : undefined,
    upperAngle: mix(firstHalf ? prev.upperAngle : 0, -90, fold(t * 2)),
    lowerAngle: t < .5 ? 90 : 90 * (1 - back(t * 2 - 1, .45)),
  };
}

function popScale(t: number, initial: number) {
  if (t < .3) return mix(initial, 1.3, easeOut(t / .3));
  const u = (t - .3) / .7;
  return 1 + .3 * (1 - u) * Math.cos(1.25 * Math.PI * u);
}

export function numberTransition(from: NumberFrame, to: NumberFrame, effect: NumberEffect,
  format: Intl.NumberFormat, popIcon: boolean, duration = durations[effect]) {
  const pairs = align(from.cells, to.cells);
  const direction = to.value >= from.value ? 1 : -1;
  const lowest = Math.min(0, ...pairs.map(({ a, b }) => (b ?? a)!.place ?? 0));
  const delay = (c: Cell) => effect === "odometer" && c.place !== undefined
    ? Math.min(500, (c.place - lowest) * stagger) : 0;
  const lastDelay = Math.max(0, ...pairs.map(({ a, b }) =>
    a?.text === b?.text && a?.position === undefined ? 0 : delay((b ?? a)!)));
  const end = popIcon && effect === "pop" ? outlineDuration : duration + lastDelay;
  const precision = (v: number) => [...(format.formatToParts(v).find(p => p.type === "fraction")?.value ?? "")].length;
  const decimals = effect === "count-up" ? Math.max(from.precision ?? precision(from.value), precision(to.value)) : 0;
  const factor = 10 ** (decimals + (format.resolvedOptions().style === "percent" ? 2 : 0));

  return (elapsed: number): NumberFrame => {
    if (elapsed >= end) return to;
    const t = clamp(elapsed / duration);
    if (effect === "count-up") {
      const p = 1 - 2 ** (-10 * t);
      const value = from.value * (1 - p) + to.value * p;
      const rounded = Math.round(value * factor) / factor;
      return { value, precision: decimals, cells: [{
        key: "number", text: format.format(Number.isFinite(rounded) ? rounded : value),
        width: mix(from.cells[0].width!, to.cells[0].width!, p),
      }] };
    }
    const progress = standard(t);
    const cells = pairs.map(({ a, b }) => {
      const target = (b ?? a)!;
      const cell: Cell = {
        ...target, width: mix(a?.width ?? 0, b?.width ?? 0, progress),
        alpha: mix(a ? a.alpha ?? 1 : 0, b ? 1 : 0, progress),
      };
      if (effect === "odometer" && target.digit !== undefined) {
        const start = a?.position ?? a?.digit ?? 0;
        const distance = (b?.digit ?? 0) - start;
        const delta = a?.digit === b?.digit ? mod(distance + 5) - 5 : direction * mod(direction * distance);
        const p = clamp((elapsed - (a?.position === undefined ? delay(target) : 0)) / duration);
        if (delta && p < 1) cell.position = start + delta * back(p, .66);
        else delete cell.position;
      } else if (effect === "slide" && target.place !== undefined && (!a || !b)) {
        const empty = { key: target.key, text: "" };
        cell.layers = crossfade(a ?? empty, b ?? empty, t, direction, true);
      } else if (a && b && (a.text !== b.text || a.layers || a.flap)) {
        if (effect === "flip" && a.digit !== undefined && b.digit !== undefined) cell.flap = flip(a, t);
        else if (effect === "slide" || effect === "blur-morph") {
          cell.layers = crossfade(a, b, t, effect === "slide" ? direction : 0, effect === "slide");
        }
      }
      return cell;
    });
    return {
      cells, value: to.value,
      scale: effect === "pop" ? popScale(t, from.scale ?? 1) : undefined,
      ring: effect === "pop" && popIcon ? easeOut(elapsed / end) : undefined,
    };
  };
}
