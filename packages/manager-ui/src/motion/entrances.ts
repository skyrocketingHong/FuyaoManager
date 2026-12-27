import { kinds, motion, stagger, standard, timing, type Kind, type Motion } from "./motionTokens";
import { surfaceMotion, surfaceSelector } from "./surfaceMotion";
import "./entrance.css";
const cssSupports = (property: string, value: string) => typeof CSS !== "undefined" && typeof CSS.supports === "function" ? CSS.supports(property, value) : false;


const groups = "tbody,ul,ol,[role=list],[data-motion-list]";
const item = "tbody > tr:not(.ant-table-measure-row),ul > li,ol > li,[role=listitem],[data-motion-list] > *";
const cards = ".standard-card,.table-panel,.loading-state,.ant-empty,.ant-skeleton,.ant-spin-spinning";
const local = "[data-entrance],.ant-alert,.ant-tabs-tabpane-active,.ant-collapse-panel,details[open]";
const candidates = [surfaceSelector, local, item, cards, groups].join(",");
const excluded = "[data-motion-retiring],.ant-picker-calendar,.ant-select-selection-overflow,[data-motion-tools],[inert],.ant-select-dropdown,.ant-dropdown,.ant-dropdown-menu,.ant-pagination,.ant-tabs-nav,.ant-picker-dropdown,.ant-menu,.ant-table-virtual,.ant-notification,.ant-message,.ant-masonry";
const moving = new WeakMap<HTMLElement, Animation[]>();

export function isEntranceAnimation(animation: Animation) {
  const target = (animation.effect as KeyframeEffect | null)?.target;
  return target instanceof HTMLElement && moving.get(target)?.includes(animation) === true;
}

function play(el: HTMLElement, frames: Keyframe[], duration: number, easing: string, delay = 0) {
  const animation = el.animate(frames, { duration, delay, easing, fill: "backwards" });
  const animations = moving.get(el) || [];
  animations.push(animation);
  moving.set(el, animations);
  const done = () => {
    const index = animations.indexOf(animation);
    if (index >= 0) animations.splice(index, 1);
  };
  void animation.finished.then(done, done);
}

function stop(el: HTMLElement) {
  moving.get(el)?.forEach(animation => animation.cancel());
  moving.delete(el);
}
function category(el: HTMLElement): Kind {
  const explicit = el.dataset.entrance as Kind;
  if (kinds.includes(explicit)) return explicit;
  if (el.matches(".ant-tabs-tabpane-active")) return "page";
  if (el.matches(".ant-collapse-panel,details,.ant-table-expanded-row")) return "accordion";
  if (el.matches(".ant-alert")) return "toast";
  return "list";
}

function reveal(el: HTMLElement, kind: Kind, index: number, reduce: boolean, reverse = false, replay = false, inserted = false, t = motion(kind)) {
  if (el.closest("[data-ui-skin]")?.matches("[data-ui-reduced-motion],[data-glass-still]")) {
    stop(el);
    return;
  }
  const { duration, easing } = timing(kind, t);
  const delay = reduce ? 0 : kind === "list" ? stagger(index, t) + (inserted ? duration * .38 : 0) : kind === "toolbar" ? 0 : t.stagger * t.speed;
  const previous = !replay && moving.get(el)?.length ? getComputedStyle(el) : undefined;
  const alpha = previous ? Number(previous.opacity) : 0;
  const start = previous && { translate: previous.translate, scale: previous.scale };
  stop(el);
  const fade = kind === "toolbar" ? 140 : kind === "page" ? Math.min(t.duration,160) : Math.min(170, t.duration / 2);
  play(el, [{ opacity: alpha }, { opacity: 1 }], (reduce ? 110 : fade) * t.speed, "ease-out", delay);
  if (reduce) return;
  const distance = t.offset;
  const shift = kind === "page" ? (reverse ? -distance : distance) + "px 0" : "0 " +
    (kind === "toolbar" ? -3 : kind === "toast" || kind === "accordion" ? -distance : distance) + "px";
  const scale = t.scale;
  play(el, [start ?? { translate: shift, scale }, { translate: "none", scale: 1 }], duration, easing, delay);
  if (kind === "toolbar") {
    play(el, [{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0% 0 0)" }], 240 * t.speed, standard);
    for (const button of el.querySelectorAll<HTMLElement>("button,[role=button],.ant-select")) {
      if (button.matches("[data-motion-immediate]")) continue;
      stop(button);
      play(button, [{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0% 0 0)" }],
        260 * t.speed, standard, t.stagger * t.speed * 2 / 3);
      play(button, [{ opacity: .72, translate: -distance + "px 0" }, { opacity: 1, translate: "none" }],
        280 * t.speed, standard, t.stagger * t.speed);
    }
  }
  if (inserted && kind === "list") {
    // Rows cannot interpolate CSS height reliably. Reveal the exact gap while
    // siblings travel from their previous layout to the committed one.
    play(el, [{ clipPath: "inset(0 0 100% 0)" }, { clipPath: "inset(0 0 0% 0)" }], duration, standard);
  }
  if (kind === "accordion" && !el.matches("details,tr") && !el.hidden) {
    play(el, [{ height: "0px", overflow: "clip" }, { height: el.offsetHeight + "px", overflow: "clip" }], duration, easing);
  }
}

// Store offsets within the original layout, independent of scroll and of transforms
// applied by drag-and-drop or the compositor. Never detach or clone live controls.
function listMotion() {
  const boxes = new WeakMap<HTMLElement, { x: number; y: number; width: number }>();
  const members = new WeakMap<HTMLElement, HTMLElement[]>();
  const shifts = new WeakMap<HTMLElement, { animation: Animation; dx: number; dy: number }>();
  return (parent: HTMLElement, reduce: boolean, changed: boolean, t: Motion) => {
    if (parent.closest(excluded) ||
      parent.querySelector(":scope > [data-waypoint-id],:scope > [data-action-id],:scope > [aria-roledescription=sortable]")) return;
    const rows = Array.from(parent.children).filter((el): el is HTMLElement =>
      el instanceof HTMLElement && el.matches(item) && !el.hidden && !el.hasAttribute("data-motion-retiring"));
    const previous = members.get(parent);
    members.set(parent, rows);
    const layout = rows.map(row => ({ x: row.offsetLeft, y: row.offsetTop, width: row.offsetWidth }));
    let delay = 0;
    // A whole collection replacement can be an account or permission change.
    // Only fade ordinary display rows within the same, still populated list.
    if (!reduce && changed && previous && previous.length > rows.length && rows.some(row => boxes.has(row))) {
      const removed = previous.filter(row => !row.isConnected);
      if (removed.length <= 8) for (const row of removed) {
        const before = boxes.get(row);
        if (!before?.width || !row.matches("li,tr") || row.matches("[tabindex],[contenteditable],[role=button]") ||
          row.querySelector(":not(td,th,span,div,b,strong,small,time,code,em,p,br),[contenteditable],[tabindex],[role=button]")) continue;
        const copy = row.cloneNode(true) as HTMLElement;
        copy.inert = true;
        copy.setAttribute("aria-hidden", "true");
        copy.dataset.motionRetiring = "";
        for (const el of [copy, ...copy.querySelectorAll("[id],[data-row-key]")]) {
          el.removeAttribute("id");
          el.removeAttribute("data-row-key");
        }
        Object.assign(copy.style, { position: "absolute", left: before.x + "px", top: before.y + "px",
          width: before.width + "px", pointerEvents: "none" });
        parent.append(copy);
        delay = 100 * t.speed;
        const fade = copy.animate([{ opacity: 1 }, { opacity: 0 }], { id: "list-exit", duration: delay, easing: "ease-in" });
        const remove = () => copy.remove();
        void fade.finished.then(remove, remove);
      }
    }
    rows.forEach((row, i) => {
      const old = boxes.get(row), next = layout[i];
      boxes.set(row, next);
      if (!changed || !old || reduce || row.dataset.reordering !== undefined || row.matches("[aria-grabbed=true]")) return;
      const prior = shifts.get(row);
      let dx = old.x - next.x, dy = old.y - next.y;
      if (!dx && !dy) return;
      if (prior) {
        const remaining = 1 - (prior.animation.effect?.getComputedTiming().progress ?? 1);
        dx += prior.dx * remaining;
        dy += prior.dy * remaining;
        prior.animation.cancel();
      }
      const animation = row.animate([{ transform: "translate(" + dx + "px," + dy + "px)" }, { transform: "translate(0,0)" }],
        { id: "list-shift", delay, fill: "backwards", composite: "add", duration: t.duration * t.speed, easing: standard });
      shifts.set(row, { animation, dx, dy });
      const done = () => { if (shifts.get(row)?.animation === animation) shifts.delete(row); };
      void animation.finished.then(done, done);
    });
  };
}

export function observeEntrances() {
  if (typeof MutationObserver !== "function" || !document.body.animate || !window.matchMedia) return;
  const root = document.documentElement;
  const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
  const surfaces = surfaceMotion(preference);
  const layout = listMotion();
  const recent = new Map<Kind, HTMLElement>();
  function reduceNow() {
    if (preference.matches) {
      for (const el of document.querySelectorAll<HTMLElement>(candidates)) stop(el);
      for (const animation of document.getAnimations()) {
        if (animation.id === "list-shift" || animation.id === "list-exit" || animation.id === "motion-replay") animation.cancel();
      }
      surfaces.finish();
    }
  }
  preference.addEventListener("change", reduceNow);
  let reverse = false;
  function select(event: Event) {
    const tab = (event.target as Element)?.closest?.("[role=tab],.ant-segmented-item");
    const current = tab?.parentElement?.querySelector("[aria-selected=true],.ant-segmented-item-selected");
    reverse = !!(tab && current && tab.compareDocumentPosition(current) & Node.DOCUMENT_POSITION_FOLLOWING);
  }
  document.addEventListener("click", select, true);

  let lastReplay = "";
  function sync() {
    const style = getComputedStyle(root);
    const fold = motion("accordion", style), page = motion("page", style), toast = motion("toast", style);
    const set = (key: string, value: string) => {
      if (root.style.getPropertyValue("--motion-" + key) !== value) root.style.setProperty("--motion-" + key, value);
    };
    set("fold", fold.duration * fold.speed + "ms");
    set("unfold-exit", 200 * fold.speed + "ms");
    set("fold-delay", fold.stagger * fold.speed + "ms");
    set("fold-offset", fold.offset + "px");
    set("page-delay", page.stagger * page.speed + "ms");
    set("page-in", page.duration * page.speed + "ms");
    set("page-out", 120 * page.speed + "ms");
    set("page-fade", Math.min(page.duration, 160) * page.speed + "ms");
    set("page-offset", page.offset + "px");
    set("stack", toast.duration * toast.speed + "ms");
    set("stack-ease", timing("toast", toast).easing);
    const request = style.getPropertyValue("--motion-replay").trim();
    if (!request || request === lastReplay) return;
    lastReplay = request;
    const kind = kinds[Number(request.split(" ")[0])];
    if (!kind) return;
    const el = recent.get(kind);
    if (el?.isConnected && el.getClientRects().length && !el.closest("[inert],[aria-hidden=true]")) {
      if (el.matches(surfaceSelector)) surfaces.replay(el);
      else if (kind === "list" && el.matches(item) && el.parentElement) {
        Array.from(el.parentElement.children).forEach((child, index) => {
          if (child instanceof HTMLElement && child.matches(item)) reveal(child, kind, index, preference.matches, false, true);
        });
      } else reveal(el, kind, 0, preference.matches, reverse, true);
    } else if (kind === "page") {
      const page = document.querySelector<HTMLElement>(".workspace,.module-page-app,.driver-content,.login-form-panel");
      if (page) reveal(page, kind, 0, preference.matches, reverse, true);
    }
  }
  sync();

  function scan(roots: Set<HTMLElement>, changed: Set<HTMLElement>, attributes: Set<HTMLElement>) {
    const nodes = new Set<HTMLElement>();
    for (const node of roots) {
      if (!node.isConnected || node.closest("[data-motion-tools]")) continue;
      if (node.matches(candidates)) nodes.add(node);
      node.querySelectorAll<HTMLElement>(candidates).forEach(el => nodes.add(el));
    }
    const parents = new Set<HTMLElement>();
    const indexes = new Map<Element, number>();
    const entering = new Set<HTMLElement>();
    const incremental = new Set<HTMLElement>();
    const reveals: { el: HTMLElement; kind: Kind; index: number; inserted: boolean }[] = [];
    const settings: Partial<Record<Kind, Motion>> = {};
    const preset = (kind: Kind) => settings[kind] ??= motion(kind);
    for (const parent of changed) if (Array.from(parent.children).some(child =>
      child instanceof HTMLElement && !roots.has(child) && child.matches(item) && !child.hasAttribute("data-motion-retiring"))) incremental.add(parent);
    for (const el of new Set([...nodes, ...attributes])) {
      if (!el.isConnected || el.closest("[data-motion-tools]")) continue;
      if (el.matches(surfaceSelector)) {
        surfaces.update(el);
        const kind = surfaces.kind(el);
        if (el.dataset.motionPhase === "in") recent.set(kind, el);
        continue;
      }
      if (el.closest(excluded)) continue;
      if (el.matches(groups)) parents.add(el);
      if (el.matches("details,.ant-collapse-panel")) {
        if (el.matches("details[open],.ant-collapse-panel-active")) recent.set("accordion", el);
        continue;
      }
      if (!el.matches([local,item,cards].join(",")) || el.hidden || el.closest("[hidden],.ant-tabs-tabpane-hidden")) continue;
      if (el.matches(".ant-tabs-tabpane:not(.ant-tabs-tabpane-active)")) continue;
      if (el.matches("[data-motion-fold]") && cssSupports("interpolate-size", "allow-keywords")) {
        recent.set("accordion", el);
        continue;
      }
      if (el.matches(".ant-alert-error,.ant-alert-warning,[data-motion-immediate]") ||
        el.querySelector(".safety-action,.ant-btn-dangerous,.ant-btn-color-danger,[data-motion-immediate]")) continue;
      if (el.parentElement?.closest(".ant-dropdown-menu,.ant-select-selection-overflow,.ant-table-measure-row")) continue;
      const parent = el.parentElement;
      if (!parent || el.matches("tr") && !el.offsetHeight) continue;
      if (el.matches(item) && el.closest("[data-waypoint-id],[data-action-id]") && !roots.has(el)) continue;
      if (el.matches(cards) && entering.has(parent)) continue;
      if (el.matches(item) && parent.matches(".ant-table-tbody") && parent.closest(".ant-picker")) continue;
      entering.add(el);
      const kind = category(el);
      const index = indexes.get(parent) || 0;
      indexes.set(parent, index + 1);
      recent.set(kind, el);
      reveals.push({ el, kind, index, inserted: incremental.has(parent) });
    }
    for (const parent of changed) if (parent.isConnected && parent.matches(groups)) parents.add(parent);
    // Read row visibility before starting any row animation. Each batch uses
    // the current theme once per kind, retaining every row's individual delay.
    for (const { el, kind, index, inserted } of reveals) {
      reveal(el, kind, index, preference.matches, reverse, false, inserted, preset(kind));
    }
    for (const parent of parents) layout(parent, preference.matches, changed.has(parent), preset("list"));
    for (const [kind, el] of recent) if (!el.isConnected) recent.delete(kind);
    surfaces.prune();
  }

  const observer = new MutationObserver(records => {
    const added = new Set<HTMLElement>(), changed = new Set<HTMLElement>(), attributes = new Set<HTMLElement>();
    for (const record of records) {
      const el = record.target;
      if (!(el instanceof HTMLElement)) continue;
      if (record.type === "attributes") {
        if (el.matches(surfaceSelector) || el.hasAttribute("data-motion-phase")) attributes.add(el);
        else if (record.attributeName === "open" || record.attributeName === "hidden" ||
          el.matches(".ant-collapse-panel-active") || el.matches(".ant-tabs-tabpane-active") && !record.oldValue?.includes("ant-tabs-tabpane-active")) attributes.add(el);
        continue;
      }
      if (![...record.addedNodes, ...record.removedNodes].some(child =>
        child instanceof HTMLElement && !child.hasAttribute("data-motion-retiring"))) continue;
      for (const child of record.addedNodes) if (child instanceof HTMLElement && !child.hasAttribute("data-motion-retiring")) added.add(child);
      if (el.matches(groups)) changed.add(el);
    }
    // React also uses remove/insert to move keyed rows. Play only the layout
    // displacement for these survivors, never a second entrance.
    for (const record of records) {
      for (const node of record.removedNodes) if (node instanceof HTMLElement && node.isConnected) added.delete(node);
    }
    if (added.size || changed.size || attributes.size || records.some(record =>
      Array.from(record.removedNodes).some(node => node instanceof HTMLElement))) scan(added, changed, attributes);
  });
  observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeOldValue: true, attributeFilter: ["class","hidden","open"] });
  const tokens = new MutationObserver(sync);
  tokens.observe(root, { attributes: true, attributeFilter: ["style"] });
  scan(new Set([document.body]), new Set(), new Set());
  return () => {
    observer.disconnect();
    tokens.disconnect();
    document.removeEventListener("click", select, true);
    preference.removeEventListener("change", reduceNow);
    surfaces.dispose();
    recent.clear();
  };
}
