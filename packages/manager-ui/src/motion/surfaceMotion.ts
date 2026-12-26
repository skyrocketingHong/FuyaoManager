import { linear, motion, spring, standard, timing, type Kind, type Motion } from "./motionTokens";
const cssSupports = (property: string, value: string) => typeof CSS !== "undefined" && typeof CSS.supports === "function" ? CSS.supports(property, value) : false;


export const surfaceSelector = [
  ".ant-dropdown", ".ant-dropdown-menu-submenu-popup", ".ant-select-dropdown", ".ant-picker-dropdown",
  ".ant-popover:not(.status-popover)", ".ant-tooltip", ".ant-modal", ".ant-drawer-content-wrapper",
  ".ant-message-notice", ".ant-notification-notice",
].join(",");
const phase = /(?:^|\s)(?:ant-(?:zoom(?:-big(?:-fast)?)?|slide-\w+|drawer-panel-motion-\w+|(?:message|notification)-fade)|anchored-dialog)-(appear|enter|leave)(-active|-prepare|-start)(?:\s|$)/;
const center = "50% 50%";

export function anchor(placement: string, offset: number) {
  const side = placement.toLowerCase();
  const horizontal = side.startsWith("right") || side.startsWith("left");
  const backwards = side.startsWith("top") || side.startsWith("left");
  const shift = (backwards ? offset : -offset) + "px";
  const near = backwards ? "100%" : "0%";
  const cross = /(?:Left|Top)$/.test(placement) ? "0%" : /(?:Right|Bottom)$/.test(placement) ? "100%" : "50%";
  return horizontal ? { shift: shift + " 0px", origin: near + " " + cross, horizontal }
    : { shift: "0px " + shift, origin: cross + " " + near, horizontal };
}

type Point = { x: number; y: number };
export function clickOrigin(point: Point, rect: Pick<DOMRect, "left" | "top" | "width" | "height">) {
  return Math.max(0, Math.min(point.x - rect.left, rect.width)) + "px " +
    Math.max(0, Math.min(point.y - rect.top, rect.height)) + "px";
}
type Surface = Exclude<Kind, "list" | "toolbar" | "accordion">;
function surfaceKind(el: HTMLElement, point?: Point): Surface {
  if (el.matches(".ant-modal")) return el.matches(".motion-preview") && point ? "preview" : "panel";
  if (el.matches(".ant-drawer-content-wrapper")) return "page";
  if (el.matches(".ant-message-notice,.ant-notification-notice")) return "toast";
  if (el.matches(".ant-tooltip")) return "tooltip";
  if (el.matches(".ant-dropdown-menu-submenu-popup")) return "submenu";
  return "menu";
}
function pose(el: HTMLElement, kind: Kind, t: Motion, point?: Point) {
  if (kind === "preview" && point) return { shift: "0px 0px", origin: clickOrigin(point, el.getBoundingClientRect()), scale: String(t.scale) };
  if (kind === "panel") return { shift: "0px " + t.offset + "px", origin: center, scale: String(t.scale) };
  if (kind === "page") {
    const dir = el.closest(".ant-drawer")?.className.match(/ant-drawer-(right|left|top|bottom)\b/)?.[1];
    const shift = dir === "left" ? "-100% 0" : dir === "top" ? "0 -100%" : dir === "bottom" ? "0 100%" : "100% 0";
    return { shift, origin: center, scale: "1" };
  }
  if (kind === "toast") {
    const placement = el.closest(".ant-notification,.ant-message")?.className.match(/(?:notification|message)-(top|bottom)(Right|Left)?\b/);
    const shift = placement?.[2] ? (placement[2] === "Left" ? -1 : 1) * t.offset + "px 0" :
      "0 " + (placement?.[1] === "bottom" ? 1 : -1) * t.offset + "px";
    return { shift, scale: String(t.scale), origin: center };
  }
  const placement = el.className.match(/-placement-(\w+)/)?.[1] || (kind === "submenu" ? "right" : "bottomLeft");
  const { shift, origin, horizontal } = anchor(placement, t.offset);
  if (kind === "tooltip") return { shift, origin, scale: String(t.scale) };
  const cross = kind === "submenu" ? .98 : .96;
  return { shift, origin: kind === "submenu" ? (horizontal && placement.startsWith("left") ? "100% 50%" : "0% 50%") : origin,
    scale: horizontal ? t.scale + " " + cross : cross + " " + t.scale };
}
const children = ".ant-modal-header,.ant-modal-body,.ant-modal-footer,.ant-drawer-body,.ant-popover-inner-content,.ant-dropdown-menu,.rc-virtual-list-holder";
const buttons = ".ant-modal-close,.ant-modal-footer button";
const fadeTime = { menu: 170, submenu: 170, tooltip: 100, panel: 80, preview: 110, page: 160, toast: 160 };

function follow(el: HTMLElement, kind: Kind, t: Motion, duration: number) {
  if (kind === "tooltip" || kind === "toast") return [];
  const effects: Animation[] = [];
  for (const child of el.querySelectorAll<HTMLElement>(children)) {
    if (child.closest(surfaceSelector) !== el || child.parentElement?.closest(children)) continue;
    const x = Math.min(10, Math.max(6, child.offsetWidth * .04));
    effects.push(child.animate([{ translate: -x + "px 0", opacity: .72 },
      { translate: "none", opacity: 1 }], { duration: duration * .65, delay: (kind === "preview" || kind === "page" ? 25 : t.stagger) * t.speed,
        easing: standard, fill: "backwards" }));
  }
  if (kind === "preview") {
    const easing = linear(spring(640, 38, 360));
    el.querySelectorAll(buttons).forEach(button => effects.push(button.animate([{ scale: .7 }, { scale: 1 }],
      { duration: 360 * t.speed, delay: t.stagger * t.speed, easing: cssSupports("animation-timing-function", easing) ? easing : standard, fill: "backwards" })));
  }
  return effects;
}

export function surfaceMotion(reduced: MediaQueryList) {
  const active = new Map<HTMLElement, Animation[]>();
  const dialogs = new Set<HTMLElement>();
  const points = new WeakMap<HTMLElement, Point>();
  let click: Point | undefined, keyTime = -Infinity;
  function capture(event: MouseEvent) {
    if ((event.target as Element)?.closest?.("[data-motion-tools]")) return;
    click = event.detail ? { x: event.clientX, y: event.clientY } : undefined;
    if (click) keyTime = -Infinity;
  }
  function keyboard(event: KeyboardEvent) {
    click = undefined;
    keyTime = event.key === "Enter" || event.key === " " || event.ctrlKey || event.metaKey ? performance.now() : -Infinity;
  }
  document.addEventListener("click", capture, true);
  document.addEventListener("keydown", keyboard, true);

  function clear(el: HTMLElement) {
    active.get(el)?.forEach(a => a.cancel());
    active.delete(el);
    delete el.dataset.motionPhase;
    for (const name of ["from-shift","from-scale","from-alpha","closed-shift","closed-scale","surface-origin","surface-time","surface-ease","surface-delay"])
      el.style.removeProperty("--" + name);
  }
  function prune() {
    for (const el of active.keys()) if (!el.isConnected) clear(el);
    for (const el of dialogs) if (!el.isConnected || el.closest<HTMLElement>(".ant-modal-wrap")?.style.display === "none" ||
      el.closest(".ant-drawer-content-wrapper-hidden")) dialogs.delete(el);
    document.body.toggleAttribute("data-motion-depth", dialogs.size > 0);
  }
  function update(el: HTMLElement) {
    const match = phase.exec(el.className);
    if (!match) {
      if (active.has(el)) clear(el);
      return;
    }
    const closing = match[1] === "leave";
    const next = match[2] !== "-active" ? "hold" : closing ? "out" : "in";
    const previous = el.dataset.motionPhase;
    if (next === previous) return;
    if (!closing && previous !== "hold") {
      const x = el.style.getPropertyValue("--preview-x");
      const y = el.style.getPropertyValue("--preview-y");
      const origin = x && y ? { x: Number(x), y: Number(y) } : click;
      if (origin && Number.isFinite(origin.x) && Number.isFinite(origin.y)) points.set(el, origin);
      else points.delete(el);
    }
    const point = points.get(el);
    const kind = surfaceKind(el, point);
    const t = motion(kind);
    const modal = kind === "panel" || kind === "preview" || kind === "page";
    if (modal) {
      if (closing) dialogs.delete(el);
      else if (!el.closest("#root,#app")) dialogs.add(el);
    }
    // Read the painted pose before changing action or origin. Ant can spend
    // several frames measuring the popup between two active phases.
    const style = getComputedStyle(el);
    const from = previous && !(previous === "hold" && !closing && Number(style.opacity) === 0) ? { shift: style.translate, scale: style.scale, alpha: style.opacity } : undefined;
    const set = (key: string, value: string) => el.style.setProperty("--" + key, value);
    active.get(el)?.forEach(a => a.cancel());
    const effects: Animation[] = [];
    active.set(el, effects);
    // The held preview is already scaled. Measure the final layout, never
    // the previous painted rectangle, when converting the viewport click.
    el.dataset.motionPhase = "measure";
    const closed = pose(el, kind, t, point);
    const alpha = from ? Number(from.alpha) : closing ? 1 : 0;
    set("from-alpha", String(alpha));
    // Ant measures the popup during preparation. Keep its resting bounds until
    // entry starts, unless we are resuming an interrupted animation.
    set("from-shift", from?.shift ?? (next === "in" ? closed.shift : "0px 0px"));
    set("from-scale", from?.scale ?? (next === "in" ? closed.scale : "1"));
    set("closed-shift", closed.shift);
    set("closed-scale", closed.scale);
    if (!closing || !previous) set("surface-origin", closed.origin);
    if (!closing && modal) document.documentElement.style.setProperty("--motion-depth", 360 * t.speed + "ms");
    el.dataset.motionPhase = next;
    if (next === "hold") return;
    const entry = timing(kind, t);
    const late = kind === "panel" && !closing && keyTime !== -Infinity && performance.now() - keyTime > 280;
    if (modal && !closing) keyTime = -Infinity;
    const duration = late ? 1 : reduced.matches ? 120 * t.speed : closing ? (kind === "page" ? 120 : 150) * t.speed : entry.duration;
    set("surface-time", duration + "ms");
    const delay = !closing && !reduced.matches && (kind === "toast" || kind === "tooltip" || kind === "page") ? t.stagger * t.speed : 0;
    set("surface-delay", delay + "ms");
    const large = el.offsetWidth > 520 || el.offsetHeight > 360;
    set("surface-ease", large && (kind === "menu" || kind === "submenu") ? standard : entry.easing);
    if (!reduced.matches) {
      const fade = fadeTime[kind];
      effects.push(el.animate([{ opacity: alpha }, { opacity: closing ? 0 : 1 }],
        { delay, duration: closing ? duration : Math.min(duration, fade * t.speed), easing: closing ? "ease-in" : "ease-out", fill: "both" }));
      if (!closing && !late && alpha === 0) effects.push(...follow(el, kind, t, duration));
    }
  }
  function kind(el: HTMLElement) { return surfaceKind(el, points.get(el)); }
  function replay(el: HTMLElement) {
    if (el.dataset.motionPhase === "out") return;
    const type = kind(el);
    const t = motion(type);
    const { duration, easing } = timing(type, t);
    el.getAnimations({ subtree: true }).filter(a => a.id === "motion-replay").forEach(a => a.cancel());
    const closed = pose(el, type, t, points.get(el));
    const delay = !reduced.matches && (type === "toast" || type === "tooltip" || type === "page") ? t.stagger * t.speed : 0;
    const id = "motion-replay";
    el.animate([{ opacity: 0 }, { opacity: 1 }],
      { id, delay, duration: (reduced.matches ? 120 : Math.min(fadeTime[type], t.duration)) * t.speed, fill: "backwards", easing: "ease-out" });
    if (reduced.matches) return;
    el.animate([{ translate: closed.shift, scale: closed.scale, transformOrigin: closed.origin },
      { translate: "none", scale: 1, transformOrigin: closed.origin }], { id, delay, duration, fill: "backwards", easing });
    for (const animation of follow(el, type, t, duration)) animation.id = id;
  }
  function finish() {
    for (const effects of active.values()) effects.forEach(effect => effect.cancel());
  }
  return { update, prune, kind, replay, finish, dispose() {
    document.removeEventListener("click", capture, true);
    document.removeEventListener("keydown", keyboard, true);
    for (const el of active.keys()) clear(el);
    dialogs.clear();
    prune();
  } };
}
