import { applySkinMotion } from "../theme/skinMotion";
// One numeric tuple per preset keeps the existing bounded theme channel small.
const cssSupports = (property: string, value: string) => typeof CSS !== "undefined" && typeof CSS.supports === "function" ? CSS.supports(property, value) : false;

export const presets = {
  menu:     { duration: 360, offset: 6, stagger: 25, scale: .86, bounce: 1.45 },
  submenu:  { duration: 360, offset: 8, stagger: 25, scale: .88, bounce: 1.45 },
  panel:    { duration: 180, offset: 8, stagger: 25, scale: .94, bounce: .68 },
  preview:  { duration: 540, offset: 0, stagger: 60, scale: .78, bounce: 26 },
  toolbar:  { duration: 160, offset: 10, stagger: 30, scale: .96, bounce: 0 },
  tooltip:  { duration: 140, offset: 4, stagger: 0, scale: .97, bounce: 0 },
  accordion:{ duration: 280, offset: 6, stagger: 40, scale: .99, bounce: 0 },
  list:     { duration: 240, offset: 8, stagger: 30, scale: .98, bounce: 0 },
  toast:    { duration: 460, offset: 12, stagger: 0, scale: .96, bounce: 30 },
  page:     { duration: 240, offset: 8, stagger: 0, scale: .99, bounce: 0 },
};
export type Kind = keyof typeof presets;
export const kinds = /* @__PURE__ */ Object.keys(presets) as Kind[];
export type Motion = typeof presets[Kind] & { speed: number };
export const standard = "cubic-bezier(0.22, 1, 0.36, 1)";
export const motionNames = /* @__PURE__ */ kinds.map(kind => "--motion-" + kind).concat("--motion-replay", "--motion-rate");
export const defaults = (kind: Kind): Motion => ({ ...presets[kind], speed: 1 });
export const serializeMotion = (t: Motion) => [t.duration, t.offset, t.stagger, t.scale, t.bounce, t.speed].join(" ");
export function parseMotion(kind: Kind, raw: string): Motion {
  const parts = raw.trim().split(/\s+/).map(Number);
  const [duration, offset, stagger, scale, bounce, speed] = parts;
  if (parts.length !== 6 || !parts.every(Number.isFinite) || duration < 120 || duration > 800 ||
    offset < 0 || offset > 40 || stagger < 0 || stagger > 120 || scale < .5 || scale > 1 ||
    speed < .5 || speed > 2 || bounce < 0 || bounce > 50) return defaults(kind);
  if ((kind === "menu" || kind === "submenu") && (bounce < 1 || bounce > 2.2) ||
    kind === "panel" && (bounce < .35 || bounce > 1) || kind === "preview" && (bounce < 16 || bounce > 50)) return defaults(kind);
  return { duration, offset, stagger, scale, bounce, speed };
}
export function motion(kind: Kind, style = getComputedStyle(document.documentElement)) {
  const t = parseMotion(kind, style.getPropertyValue("--motion-" + kind));
  applySkinMotion(kind, style, t);
  if (t.duration <= 120) {
    t.offset = Math.min(t.offset, 4);
    t.scale = Math.max(t.scale, .98);
  }
  if (style.getPropertyValue("--motion-rate").trim() === "0.25") t.speed *= 4;
  return t;
}

const panel = [0,.0617,.2047,.3798,.5541,.708,.8325,.9253,.9888,1.0278,1.0478,1.0542,1.0518,1.0446,1.0352,1.0256,1.0171,1.01,1.0047,1.0011,1];
export function spring(stiffness: number, damping: number, ms: number) {
  const decay = damping / 2, frequency = Math.sqrt(Math.abs(stiffness - decay ** 2));
  return Array.from({ length: 81 }, (_, i) => {
    if (i === 80) return 1;
    const t = i * ms / 80000;
    if (frequency < .00001) return 1 - (1 + decay * t) * Math.exp(-decay * t);
    const x = frequency * t;
    const wave = decay ** 2 < stiffness ? Math.cos(x) + decay / frequency * Math.sin(x)
      : Math.cosh(x) + decay / frequency * Math.sinh(x);
    return +(1 - Math.exp(-decay * t) * wave).toFixed(5);
  });
}
export const linear = (values: number[]) => "linear(" + values.join(",") + ")";
export function curve(kind: Kind, t: Motion) {
  if (kind === "menu" || kind === "submenu") return { easing: "cubic-bezier(0.2, " + t.bounce + ", 0.35, 1)", controls: [.2,t.bounce,.35,1] };
  if (kind === "panel" || kind === "preview" || kind === "toast") {
    const values = kind === "panel" ? t.bounce === .68 ? panel : spring(1600, 80 * t.bounce, 180)
      : spring(600, t.bounce, t.duration);
    return { easing: linear(values), values };
  }
  return kind === "toolbar" ? { easing: "ease", controls: [.25,.1,.25,1] } : { easing: standard, controls: [.22,1,.36,1] };
}
export function timing(kind: Kind, t: Motion) {
  let { easing } = curve(kind, t);
  let duration = t.duration;
  if (easing.startsWith("linear(") && !cssSupports("animation-timing-function", easing)) {
    easing = "cubic-bezier(0.18, 1.32, 0.32, 1)";
    if (kind === "panel") duration = 150;
  }
  return { duration: duration * t.speed, easing };
}
export function stagger(index: number, t: Motion) {
  return Math.min(7, index) * t.stagger * t.speed;
}
