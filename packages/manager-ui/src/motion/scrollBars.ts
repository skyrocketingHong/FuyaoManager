// The owner remains a native scroll container. The sibling layer paints only;
// pointer handling on the owner keeps wheel events and focus on the real content.
type Axis = "x" | "y";
const clamp = (value: number, maximum: number) => Math.max(0, Math.min(maximum, value));

export function thumbLength(track: number, viewport: number, content: number) {
  return Math.min(track, Math.max(32, Math.min(.4, viewport / content) * track));
}

function span(name: string, parent: HTMLElement) {
  const node = document.createElement("span");
  node.setAttribute(name, "");
  parent.append(node);
  return node;
}

type Mark = { offset: number; title: string; detail: string; group: string };
type Area = {
  owner: HTMLElement;
  layer: HTMLElement;
  rails: Partial<Record<Axis, Rail>>;
  rtl: boolean;
  marks?: Mark[];
};
type Rail = {
  area: Area;
  axis: Axis;
  node: HTMLElement;
  thumb: HTMLElement;
  start: number;
  edge: number;
  length: number;
  size: number;
  limit: number;
  view: number;
  position: number;
  offset: number;
  fade?: number;
  ticks: HTMLElement[];
  page?: { start: number; end: number; time: number };
};

function newRail(area: Area, axis: Axis): Rail {
  const node = span("data-scroll-rail", area.layer);
  node.dataset.scrollRail = axis;
  const thumb = span("data-scroll-thumb", node);
  return { area, axis, node, thumb, start: 0, edge: 0, length: 0, size: 0, limit: 0, view: 0,
    position: 0, offset: 0, ticks: [] };
}

function landmarks(area: Area, top: number) {
  const marks: Mark[] = [];
  const seen = new Set<string>();
  for (const item of area.owner.querySelectorAll<HTMLElement>("[data-scroll-landmark], [data-scroll-group]")) {
    if (item.closest("[data-scroll-area]") !== area.owner || !item.getClientRects().length) continue;
    const offset = item.getBoundingClientRect().top - top + area.owner.scrollTop;
    const { scrollLandmark: title = "", scrollPreview: detail = "", scrollGroup: group = "" } = item.dataset;
    if (item.hasAttribute("data-scroll-section")) {
      if (seen.has(title)) continue;
      seen.add(title);
    }
    const last = marks.at(-1);
    if (last && last.offset === offset && !title && group && last.group) {
      if (!last.group.split("、").includes(group)) last.group += "、" + group;
    } else if (!last || title !== last.title || group !== last.group || detail !== last.detail) {
      marks.push({ offset, title, detail, group });
    }
  }
  return marks;
}

function setPosition(rail: Rail, value: number) {
  const { owner, rtl } = rail.area;
  const next = clamp(value, rail.limit);
  if (rail.axis === "y") owner.scrollTop = next;
  else owner.scrollLeft = rtl ? -next : next;
}

function activeAt(marks: Mark[], offset: number) {
  let current: Mark | undefined;
  for (const mark of marks) {
    if (mark.offset > offset) break;
    current = mark;
  }
  return current ?? marks[0];
}

// One controller per observed document. Animation work shares scrollFade's frame.
export function createScrollBars(root: HTMLElement, schedule: () => void, refresh: () => void) {
  const areas = new Map<HTMLElement, Area>();
  const fine = window.matchMedia("(hover: hover) and (pointer: fine) and (forced-colors: none) and (prefers-contrast: no-preference)");
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const probe = span("data-scroll-probe", root);
  probe.ariaHidden = "true";
  const preview = span("data-scroll-preview-card", root);
  preview.ariaHidden = "true";
  const heading = document.createElement("strong");
  const line = document.createElement("span");
  preview.append(heading, line);
  let classic = false;
  let hover: Rail | undefined;
  let overTick = false;
  let pointer = 0;
  let drag: { rail: Rail; id: number; grab: number } | undefined;
  let lastFrame = 0;
  let previewVisible = false;
  const measure = () => {
    classic = probe.offsetWidth - probe.clientWidth > 0;
    schedule();
  };
  measure();
  window.addEventListener("focus", measure);
  window.addEventListener("resize", measure);
  fine.addEventListener("change", refresh);
  reduced.addEventListener("change", measure);

  function reveal(rail: Rail) {
    rail.node.toggleAttribute("data-scrolling", true);
    clearTimeout(rail.fade);
    rail.fade = window.setTimeout(() => rail.node.removeAttribute("data-scrolling"), 800);
  }
  function hoverRail(next?: Rail) {
    if (hover === next) return;
    if (hover) {
      hover.node.removeAttribute("data-hover");
      reveal(hover);
    }
    hover = next;
    hover?.node.setAttribute("data-hover", "");
    schedule();
  }
  function finish(event?: PointerEvent) {
    if (!drag || event && event.pointerId !== drag.id) return;
    const { rail, id } = drag;
    drag = undefined;
    rail.node.removeAttribute("data-drag");
    if (rail.node.hasPointerCapture(id)) rail.node.releasePointerCapture(id);
    reveal(rail);
    hoverRail();
    schedule();
  }
  function remove(rail: Rail) {
    if (drag?.rail === rail) finish();
    if (hover === rail) hoverRail();
    clearTimeout(rail.fade);
    rail.node.remove();
    delete rail.area.rails[rail.axis];
  }
  function release(owner: HTMLElement) {
    const area = areas.get(owner);
    if (!area) return;
    for (const rail of Object.values(area.rails)) remove(rail);
    area.layer.remove();
    owner.removeAttribute("data-scroll-area");
    areas.delete(owner);
  }
  function update(owner: HTMLElement, x: boolean, y: boolean, rtl: boolean) {
    if (!fine.matches || !owner.parentElement || !(x || y)) return release(owner);
    const axes = (x ? "x" : "") + (y ? "y" : "");
    let area = areas.get(owner);
    if (area && area.layer.parentElement !== owner.parentElement) {
      release(owner);
      area = undefined;
    }
    if (!area) {
      const layer = span("data-scroll-overlay", owner.parentElement);
      layer.ariaHidden = "true";
      area = { owner, layer, rtl, rails: {} };
      areas.set(owner, area);
    }
    area.rtl = rtl;
    area.layer.dir = rtl ? "rtl" : "ltr";
    area.marks = undefined;
    if (owner.dataset.scrollArea !== axes) owner.dataset.scrollArea = axes;
    for (const axis of ["x", "y"] as const) {
      const rail = area.rails[axis];
      if (axes.includes(axis)) area.rails[axis] ??= newRail(area, axis);
      else if (rail) remove(rail);
    }
  }

  function tickOffset(rail: Rail, mark: Mark) {
    return clamp(mark.offset / (rail.limit + rail.view) * rail.length, rail.length);
  }
  function nearest(rail: Rail) {
    let result: Mark | undefined;
    let distance = 7;
    for (const mark of rail.area.marks ?? []) {
      const delta = Math.abs(tickOffset(rail, mark) - pointer);
      if (mark.title && delta < distance) { result = mark; distance = delta; }
    }
    return result;
  }
  function handlePointer(event: PointerEvent) {
    if (!areas.size || event.pointerType === "touch" || event.defaultPrevented) return;
    if (drag) {
      if (event.pointerId !== drag.id || event.type !== "pointermove") return;
      const { rail, grab } = drag;
      const delta = (rail.axis === "x" ? event.clientX : event.clientY) - rail.start - grab;
      const ratio = delta / Math.max(1, rail.length - rail.size);
      setPosition(rail, (rail.axis === "x" && rail.area.rtl ? 1 - ratio : ratio) * rail.limit);
      schedule();
      return;
    }
    if (event.buttons && event.type === "pointermove") return;
    const target = event.target instanceof Element ? event.target : null;
    if (!target?.closest("[data-scroll-area]")) { hoverRail(); return; }
    let hit: Rail | undefined;
    let mark: Mark | undefined;
    for (let node: Element | null = target; node && !hit; node = node.parentElement) {
      const area = node instanceof HTMLElement && areas.get(node);
      if (!area) continue;
      for (const rail of Object.values(area.rails)) {
        if (rail.node.hidden || !rail.length) continue;
        const vertical = rail.axis === "y";
        const inset = vertical ? (rail.edge - event.clientX) * (area.rtl ? -1 : 1) : rail.edge - event.clientY;
        if (inset < 0 || inset > (vertical && hover === rail && rail.ticks.length ? 40 : 16)) continue;
        const where = (vertical ? event.clientY : event.clientX) - rail.start;
        if (where < -3 || where > rail.length + 3) continue;
        pointer = where;
        mark = vertical && inset >= 11 ? nearest(rail) : undefined;
        if (inset <= 16 || mark) { hit = rail; break; }
      }
    }
    overTick = !!mark;
    hoverRail(hit);
    if (!hit) return;
    schedule();
    if (event.type !== "pointerdown" || event.button !== 0 || !event.isPrimary) return;
    // Never intercept an actionable control extending to the edge of a dense row.
    if (target.closest("button,a[href],input,select,textarea,[role=button],[role=menuitem],[role=option],[contenteditable=true]")) return;
    event.preventDefault();
    event.stopPropagation();
    hit.node.setPointerCapture(event.pointerId);
    hit.page = undefined;
    const reverse = hit.axis === "x" && hit.area.rtl;
    const inside = pointer >= hit.offset && pointer <= hit.offset + hit.size;
    if (inside && !mark && hit.length > hit.size) {
      drag = { rail: hit, id: event.pointerId, grab: pointer - hit.offset };
      hit.node.setAttribute("data-drag", "");
    } else {
      const direction = (pointer < hit.offset) !== reverse ? -1 : 1;
      const end = clamp(mark ? mark.offset - 24 : hit.position + direction * .9 * hit.view, hit.limit);
      hit.page = { start: hit.position, end, time: performance.now() };
    }
  }
  function leave() { if (!drag) hoverRail(); }
  function blur() { finish(); leave(); }
  function interrupt(event: Event) {
    if (!(event.target instanceof Node)) return;
    for (const { owner, rails } of areas.values()) if (owner.contains(event.target))
      for (const rail of Object.values(rails)) rail.page = undefined;
  }
  root.addEventListener("pointerdown", handlePointer, true);
  root.addEventListener("pointermove", handlePointer, true);
  root.addEventListener("pointerleave", leave);
  root.addEventListener("wheel", interrupt, { capture: true, passive: true });
  root.addEventListener("keydown", interrupt, true);
  window.addEventListener("pointerup", finish, true);
  window.addEventListener("pointercancel", finish, true);
  window.addEventListener("lostpointercapture", finish, true);
  window.addEventListener("blur", blur);

  function showPreview(rail: Rail, mark: Mark, y: number, pill: boolean) {
    const title = pill ? mark.group : mark.title;
    if (!title) return;
    preview.toggleAttribute("data-pill", pill);
    if (heading.textContent !== title) heading.textContent = title;
    const detail = pill ? "" : mark.detail;
    if (line.textContent !== detail) line.textContent = detail;
    const width = Math.min(pill ? 220 : 330, innerWidth - 16);
    const onRight = rail.edge + width + 44 < innerWidth && (rail.area.rtl || rail.edge - 44 < width);
    const left = onRight ? rail.edge + 44 : rail.edge - 44 - width;
    preview.style.left = 8 + clamp(left - 8, innerWidth - width - 16) + "px";
    preview.toggleAttribute("data-before", !onRight);
    preview.style.top = Math.max(62, Math.min(innerHeight - 62, y)) + "px";
    previewVisible = true;
  }

  function drawTicks(rail: Rail) {
    const { area, node, ticks } = rail;
    const marks = area.marks ?? [];
    const dragging = drag?.rail === rail;
    const current = activeAt(marks, rail.position + rail.view * .3);
    let count = 0;
    for (const mark of marks) {
      if (!mark.title) continue;
      const tick = ticks[count] ??= span("data-scroll-tick", node);
      const at = tickOffset(rail, mark);
      const k = hover === rail && !dragging ? Math.max(0, 1 - Math.abs(pointer - at) / 100) : 0;
      tick.style.top = at + "px";
      tick.style.width = (k ? 6 + 20 * k ** 1.6 : 8) + "px";
      tick.style.setProperty("--tick-delay", Math.min(count, 12) * 30 + "ms");
      tick.toggleAttribute("data-current", mark === current);
      count++;
    }
    while (ticks.length > count) ticks.pop()!.remove();
    if (dragging) {
      const center = rail.offset + rail.size / 2;
      const group = activeAt(marks, rail.position + center + 3);
      if (group) showPreview(rail, group, rail.start + center, true);
    } else if (hover === rail && overTick) {
      const mark = nearest(rail);
      if (mark) showPreview(rail, mark, rail.start + tickOffset(rail, mark), false);
    }
  }

  // Clamp horizontal rails to the nearest visible scrollport, including nested
  // tables inside clipped cards where CSS sticky stops at an overflow wrapper.
  function measureArea(area: Area) {
    const { owner, layer, rails } = area;
    const bounds = owner.getBoundingClientRect();
    const origin = layer.getBoundingClientRect();
    const left = bounds.left + owner.clientLeft;
    const top = bounds.top + owner.clientTop;
    const width = owner.clientWidth, height = owner.clientHeight;
    const right = left + width, bottom = top + height;
    let floor = Math.min(innerHeight, bottom);
    if (rails.x) {
      for (let p = owner.parentElement; p; p = p.parentElement) {
        if (getComputedStyle(p).overflowY !== "visible") {
          floor = Math.min(floor, p.getBoundingClientRect().top + p.clientTop + p.clientHeight);
        }
      }
    }
    if (rails.y && (hover?.area === area || drag?.rail.area === area)) area.marks ??= landmarks(area, top);
    return { area, origin, left, right, top, bottom, width, height, floor,
      scrollTop: owner.scrollTop, scrollLeft: owner.scrollLeft,
      contentWidth: owner.scrollWidth, contentHeight: owner.scrollHeight };
  }

  function draw() {
    if (!fine.matches) {
      for (const owner of areas.keys()) release(owner);
    }
    const now = performance.now();
    const dt = Math.min(50, Math.max(1, now - lastFrame)) / 1000;
    lastFrame = now;
    previewVisible = false;
    for (const m of Array.from(areas.values(), measureArea)) {
      const { area, origin, top, left, right, bottom, floor, width, height } = m;
      for (const rail of Object.values(area.rails)) {
        const x = rail.axis === "x";
        const { node, thumb } = rail;
        const view = x ? width : height;
        const content = x ? m.contentWidth : m.contentHeight;
        rail.view = view;
        rail.limit = content - view;
        rail.length = view - 6 - (area.rails.x && area.rails.y ? 16 : 0);
        node.hidden = rail.limit <= 1 || rail.length <= 0 || (x && floor <= top + 16);
        if (node.hidden) continue;
        const edge = x ? floor - 2 : area.rtl ? left : right;
        rail.start = (x ? left : top) + 3;
        rail.edge = edge;
        node.style.transform = "translate(" + ((x ? rail.start : edge - (area.rtl ? 0 : 16)) - origin.left) +
          "px," + ((x ? edge - 16 : rail.start) - origin.top) + "px)";
        node.style[x ? "width" : "height"] = rail.length + "px";
        node.toggleAttribute("data-stuck", x && floor < bottom - 1);
        node.toggleAttribute("data-classic", classic);
        const value = clamp(x ? m.scrollLeft * (area.rtl ? -1 : 1) : m.scrollTop, rail.limit);
        if (value !== rail.position) reveal(rail);
        rail.position = value;
        const target = thumbLength(rail.length, view, content);
        if (!rail.size || rail.size > rail.length || reduced.matches || Math.abs(target - rail.size) < .25) rail.size = target;
        else {
          rail.size += (target - rail.size) * (1 - Math.exp(-14 * dt));
          schedule();
        }
        const ratio = value / rail.limit;
        rail.offset = (rail.length - rail.size) * (x && area.rtl ? 1 - ratio : ratio);
        thumb.style[x ? "width" : "height"] = rail.size + "px";
        thumb.style.transform = (x ? "translateX(" : "translateY(") + rail.offset + "px)";
        if (rail.page) {
          const progress = reduced.matches ? 1 : clamp((now - rail.page.time) / 260, 1);
          setPosition(rail, rail.page.start + (rail.page.end - rail.page.start) * (1 - (1 - progress) ** 3));
          if (progress === 1) rail.page = undefined;
          else schedule();
        }
        if (!x && (hover === rail || drag?.rail === rail)) drawTicks(rail);
      }
    }
    preview.toggleAttribute("data-show", previewVisible);
  }

  function destroy() {
    for (const owner of areas.keys()) release(owner);
    probe.remove();
    preview.remove();
    window.removeEventListener("focus", measure);
    window.removeEventListener("resize", measure);
    fine.removeEventListener("change", refresh);
    reduced.removeEventListener("change", measure);
    root.removeEventListener("pointerdown", handlePointer, true);
    root.removeEventListener("pointermove", handlePointer, true);
    root.removeEventListener("pointerleave", leave);
    root.removeEventListener("wheel", interrupt, true);
    root.removeEventListener("keydown", interrupt, true);
    window.removeEventListener("pointerup", finish, true);
    window.removeEventListener("pointercancel", finish, true);
    window.removeEventListener("lostpointercapture", finish, true);
    window.removeEventListener("blur", blur);
  }
  return { update, draw, release, destroy };
}
