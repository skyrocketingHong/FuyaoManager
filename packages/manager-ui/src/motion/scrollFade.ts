import { createScrollBars } from "./scrollBars";
import { scrollHorizontallyOnWheel } from "./scrollWheel";

export function scrollFadeEdges(scrollTop: number, clientHeight: number, scrollHeight: number) {
  const remaining = scrollHeight - clientHeight;
  if (
    ![scrollTop, clientHeight, scrollHeight].every(Number.isFinite) ||
    clientHeight <= 0 ||
    remaining <= 1
  )
    return { top: false, bottom: false };
  const position = Math.min(Math.max(scrollTop, 0), remaining);
  return { top: position > 1, bottom: remaining - position > 1 };
}

const excluded =
  "input,textarea,select,option,script,style,svg,canvas,.ant-notification,.ant-message,[contenteditable]:not([contenteditable='false']),.monaco-editor,.cm-editor,.ace_editor,[data-scroll-fade-skip],[data-overflow-overlay],[data-edge-controls],[data-scroll-overlay],[data-scroll-probe],[data-scroll-preview-card]";

interface ScrollRegion {
  element: HTMLElement;
  children: Set<Element>;
  rtl: boolean;
  bars?: { x: boolean; y: boolean };
  horizontal: boolean;
  vertical: boolean;
  controls?: HTMLElement;
  wheel?: (event: WheelEvent) => void;
  addedTabIndex?: boolean;
}

export function observeScrollFade(root: HTMLElement) {
  if (typeof ResizeObserver === "undefined") return () => {};
  const regions = new Map<HTMLElement, ScrollRegion>();
  const childOwners = new Map<Element, HTMLElement>();
  const resizeReferences = new Map<Element, number>();
  const subtrees = new Set<Element>();
  const pending = new Set<HTMLElement>();
  const geometry = new Set<HTMLElement>();
  const previousStyles = new Map<HTMLElement, string | null>();
  let frame = 0;
  let destroyed = false;
  const bars = typeof getComputedStyle === "function" && getComputedStyle(root).getPropertyValue("--ui-scrollbars").trim() === "overlay"
    ? createScrollBars(root, schedule, () => discover(root)) : undefined;

  function retainSize(element: Element) {
    const count = resizeReferences.get(element) ?? 0;
    if (count === 0) resize.observe(element);
    resizeReferences.set(element, count + 1);
  }
  function releaseSize(element: Element) {
    const count = resizeReferences.get(element) ?? 0;
    if (count > 1) resizeReferences.set(element, count - 1);
    else {
      resize.unobserve(element);
      resizeReferences.delete(element);
    }
  }

  function setFlag(element: HTMLElement, name: string, enabled: boolean) {
    if (element.hasAttribute(name) !== enabled) element.toggleAttribute(name, enabled);
  }
  function clearEdges(element: HTMLElement) {
    element.removeAttribute("data-scroll-fade");
    element.removeAttribute("data-scroll-fade-top");
    element.removeAttribute("data-scroll-fade-bottom");
    element.removeAttribute("data-scroll-inline");
    element.removeAttribute("data-scroll-left");
    element.removeAttribute("data-scroll-right");
  }
  function makeControls(element: HTMLElement, axis: "x" | "y") {
    const layer = document.createElement("span");
    layer.dataset.edgeControls = axis;
    for (const direction of [-1, 1]) {
      const button = document.createElement("button");
      button.type = "button";
      const side = axis === "x" ? direction < 0 ? "左" : "右" : direction < 0 ? "上" : "下";
      button.setAttribute("aria-label", "向" + side + "滚动");
      // Keep the current selection and focus when scrolling a menu with the pointer.
      button.onmousedown = event => event.preventDefault();
      button.onclick = event => {
        event.stopPropagation();
        const distance = direction * Math.max(24, (axis === "x" ? element.clientWidth : element.clientHeight) - 48);
        if (axis === "x") element.scrollLeft += distance;
        else element.scrollTop += distance;
      };
      layer.append(button);
    }
    element.after(layer);
    return layer;
  }
  function readEdges(region: ScrollRegion) {
    const { element, rtl } = region;
    const edges = scrollFadeEdges(element.scrollTop, element.clientHeight, element.scrollHeight);
    const horizontal = scrollFadeEdges(rtl ? -element.scrollLeft : element.scrollLeft, element.clientWidth, element.scrollWidth);
    const left = region.horizontal && (rtl ? horizontal.bottom : horizontal.top);
    const right = region.horizontal && (rtl ? horizontal.top : horizontal.bottom);
    return { region, edges, left, right, wide: horizontal.top || horizontal.bottom };
  }
  function updateEdges({ region, edges, left, right }: ReturnType<typeof readEdges>) {
    const { element } = region;
    setFlag(element, "data-scroll-fade", edges.top || edges.bottom);
    setFlag(element, "data-scroll-fade-top", edges.top);
    setFlag(element, "data-scroll-fade-bottom", edges.bottom);
    setFlag(element, "data-scroll-inline", left || right);
    setFlag(element, "data-scroll-left", left);
    setFlag(element, "data-scroll-right", right);
    const axis = left || right ? "x" : region.vertical && (edges.top || edges.bottom) ? "y" : undefined;
    if (region.controls && (axis !== region.controls.dataset.edgeControls || region.controls.previousElementSibling !== element)) {
      region.controls.remove();
      region.controls = undefined;
    }
    if (axis && !element.hasAttribute("data-scroll-buttons")) {
      const layer = region.controls ??= makeControls(element, axis);
      const [start, end] = [...layer.children] as HTMLButtonElement[];
      const focused = layer.contains(document.activeElement) ? document.activeElement : null;
      start.hidden = !(axis === "x" ? left : edges.top);
      end.hidden = !(axis === "x" ? right : edges.bottom);
      if (focused instanceof HTMLElement && focused.hidden)
        (start.hidden ? end : start).focus({ preventScroll: true });
    }
    if (axis === "x" && !element.hasAttribute("tabindex") && !element.hasAttribute("data-scroll-buttons")) {
      element.tabIndex = 0;
      region.addedTabIndex = true;
    } else if (axis !== "x" && region.addedTabIndex) {
      element.removeAttribute("tabindex");
      region.addedTabIndex = false;
    }
  }
  function scroll(event: Event) {
    const element = event.target;
    const region = element instanceof HTMLElement && regions.get(element);
    if (region) updateEdges(readEdges(region));
    if (bars) schedule();
  }
  function release(region: ScrollRegion) {
    bars?.release(region.element);
    clearEdges(region.element);
    region.controls?.remove();
    if (region.addedTabIndex) region.element.removeAttribute("tabindex");
    if (region.wheel) region.element.removeEventListener("wheel", region.wheel);
    releaseSize(region.element);
    for (const child of region.children) {
      releaseSize(child);
      if (childOwners.get(child) === region.element) childOwners.delete(child);
    }
    regions.delete(region.element);
  }
  function watchChildren(region: ScrollRegion) {
    const current = new Set(
      [...region.element.children].filter((child) => !child.matches(excluded)),
    );
    for (const child of region.children) {
      if (current.has(child)) continue;
      releaseSize(child);
      if (childOwners.get(child) === region.element) childOwners.delete(child);
    }
    for (const child of current) {
      if (region.children.has(child)) continue;
      retainSize(child);
      childOwners.set(child, region.element);
    }
    region.children = current;
  }
  function schedule() {
    if (!destroyed && !frame) frame = requestAnimationFrame(flush);
  }
  function ancestors(element: Element | null) {
    for (let current = element; current; current = current.parentElement) {
      if (current instanceof HTMLElement && regions.has(current)) {
        geometry.add(current);
        schedule();
      }
      if (current === root) break;
    }
  }
  function discover(element: Element) {
    subtrees.add(element);
    schedule();
  }

  // Transforms can grow ancestor scroll bounds, but do not change inherited
  // styles. Compare parsed declarations once per frame, including priorities.
  let before: CSSStyleDeclaration | undefined;
  const visual = new Set(["transform", "transform-origin", "translate", "rotate", "scale", "opacity"]);
  function needsDiscovery(element: HTMLElement, previous: string | null) {
    if (previous === element.getAttribute("style")) return false;
    before ??= document.createElement("div").style;
    before.cssText = previous ?? "";
    const current = element.style;
    for (const key of new Set([...before, ...current])) {
      if (!visual.has(key) && (before.getPropertyValue(key) !== current.getPropertyValue(key) ||
        before.getPropertyPriority(key) !== current.getPropertyPriority(key))) return true;
    }
    return false;
  }
  function flush() {
    frame = 0;
    if (destroyed) return;
    for (const region of regions.values()) {
      if (!region.element.isConnected || !root.contains(region.element)) release(region);
    }
    for (const [element, previous] of previousStyles) {
      if (element.isConnected && !subtrees.has(element) && needsDiscovery(element, previous)) subtrees.add(element);
    }
    previousStyles.clear();
    // A single React commit can update a container and many descendants.
    // Traverse only the outermost changed subtrees, once per animation frame.
    subtree: for (const element of subtrees) {
      if (!element.isConnected || !root.contains(element) || element.closest(excluded)) continue;
      for (let parent = element.parentElement; parent; parent = parent.parentElement) {
        if (subtrees.has(parent)) continue subtree;
      }
      if (element instanceof HTMLElement) pending.add(element);
      for (const child of element.querySelectorAll("*")) {
        if (child instanceof HTMLElement) pending.add(child);
      }
    }
    subtrees.clear();
    const elements = [...pending];
    pending.clear();
    // Read authored masks without our own fade so an existing mask always wins.
    for (const element of elements) {
      if (!regions.has(element)) continue;
      element.removeAttribute("data-scroll-fade");
      element.removeAttribute("data-scroll-inline");
    }
    const readings = elements.map((element) => {
      if (!element.isConnected || !root.contains(element) || element.closest(excluded)) return { element, eligible: false };
      const style = getComputedStyle(element);
      const customMask = [style.maskImage, style.getPropertyValue("-webkit-mask-image")].some(
        (mask) => mask && mask !== "none",
      );
      const x = ["auto", "scroll"].includes(style.overflowX);
      const horizontal = x &&
        element.matches(".ant-table-content,.ant-table-body,.driver-table,.topbar-main,.ant-tabs-nav-list,[data-scroll-row],[data-scroll-buttons]");
      const vertical = element.matches(".ant-select-dropdown :is(.rc-virtual-list-holder,.ant-select-list-holder),.ant-dropdown-menu,[data-scroll-list]");
      const y = ["auto", "scroll"].includes(style.overflowY);
      const overlay = bars && (x || y) && style.getPropertyValue("--ui-scrollbars").trim() === "overlay" &&
        (element.hasAttribute("data-scroll-area") || style.scrollbarWidth !== "none") &&
        !element.closest(".ant-tabs-nav,.ant-table-header,.ant-table-sticky-scroll,.monaco-editor,[data-scroll-native]") &&
        !element.parentElement?.querySelector(":scope > :is(.rc-virtual-list-scrollbar,.ant-select-list-scrollbar)");
      return { element, horizontal, vertical, rtl: style.direction === "rtl", bars: overlay ? { x, y } : undefined,
        eligible: (horizontal || vertical || y || overlay) && !customMask };
    });
    for (const { element, eligible, horizontal, vertical, rtl, bars: axes } of readings) {
      let region = regions.get(element);
      if (!eligible) {
        if (region) release(region);
        continue;
      }
      if (!region) {
        region = { element, children: new Set(), horizontal: false, vertical: false, rtl: false };
        if (element.hasAttribute("data-scroll-row")) {
          region.wheel = event => {
            if (element.scrollHeight <= element.clientHeight + 1) scrollHorizontallyOnWheel(element, event);
          };
          element.addEventListener("wheel", region.wheel, { passive: false });
        }
        regions.set(element, region);
        retainSize(element);
      }
      region.bars = axes;
      region.horizontal = !!horizontal;
      region.vertical = !!vertical;
      region.rtl = !!rtl;
      watchChildren(region);
      geometry.add(element);
    }
    // Keep reads together. Inserting controls can change the offset parent,
    // so measure their positions after all scroll regions have been updated.
    const edges = [];
    for (const element of geometry) {
      const region = regions.get(element);
      if (region) edges.push(readEdges(region));
    }
    geometry.clear();
    for (const reading of edges) {
      updateEdges(reading);
      const { element, bars: axes, rtl } = reading.region;
      if (axes) bars?.update(element, axes.x && reading.wide, axes.y && (reading.edges.top || reading.edges.bottom), rtl);
      else bars?.release(element);
    }
    bars?.draw();
    const bounds = [];
    for (const { region: { element, controls } } of edges) {
      if (controls) bounds.push({ controls, left: element.offsetLeft, top: element.offsetTop,
        width: element.offsetWidth, height: element.offsetHeight });
    }
    for (const { controls, left, top, width, height } of bounds) {
      controls.style.left = left + "px";
      controls.style.top = top + "px";
      controls.style.width = width + "px";
      controls.style.height = height + "px";
    }
  }
  const resize = new ResizeObserver((entries) => {
    for (const entry of entries) {
      if (entry.target instanceof HTMLElement && regions.has(entry.target)) geometry.add(entry.target);
      const owner = childOwners.get(entry.target);
      if (owner) geometry.add(owner);
    }
    if (geometry.size) schedule();
  });
  const content = new MutationObserver((records) => {
    for (const record of records) {
      const element =
        record.target instanceof Element ? record.target : record.target.parentElement;
      if (!element || element.closest(excluded)) continue;
      ancestors(element);
      if (record.attributeName === "style" && element instanceof HTMLElement) {
        if (!previousStyles.has(element)) previousStyles.set(element, record.oldValue);
        schedule();
      } else if (record.type === "attributes") discover(element);
      if (record.type === "childList") {
        if (element instanceof HTMLElement) pending.add(element);
        schedule();
        for (const node of record.addedNodes) {
          if (node instanceof Element) discover(node);
        }
      }
    }
  });
  content.observe(root, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeOldValue: true,
    attributeFilter: ["class", "style", "data-scroll-landmark", "data-scroll-group", "data-scroll-preview", "data-scroll-native"],
  });
  const refresh = () => discover(root);
  let resizeTimer: ReturnType<typeof setTimeout> | undefined;
  const onResize = () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(refresh, 120);
  };
  const loaded = (event: Event) => {
    if (event.target instanceof Element) ancestors(event.target);
  };
  const theme = new MutationObserver(refresh);
  theme.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["class", "style"],
  });
  document.addEventListener("scroll", scroll, { capture: true, passive: true });
  root.addEventListener("load", loaded, true);
  window.addEventListener("resize", onResize);
  document.fonts?.addEventListener("loadingdone", refresh);
  discover(root);
  return () => {
    destroyed = true;
    cancelAnimationFrame(frame);
    clearTimeout(resizeTimer);
    content.disconnect();
    theme.disconnect();
    resize.disconnect();
    for (const region of regions.values()) release(region);
    bars?.destroy();
    regions.clear();
    childOwners.clear();
    resizeReferences.clear();
    subtrees.clear();
    previousStyles.clear();
    geometry.clear();
    pending.clear();
    document.removeEventListener("scroll", scroll, true);
    root.removeEventListener("load", loaded, true);
    window.removeEventListener("resize", onResize);
    document.fonts?.removeEventListener("loadingdone", refresh);
  };
}

export function observeScrollEdges(node: HTMLElement) {
	const update = () => {
		const { top, bottom } = scrollFadeEdges(node.scrollTop, node.clientHeight, node.scrollHeight);
		node.toggleAttribute('data-scroll-fade', top || bottom);
		node.toggleAttribute('data-scroll-fade-top', top);
		node.toggleAttribute('data-scroll-fade-bottom', bottom);
	};
	const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
	resize?.observe(node);
	for (const child of node.children) resize?.observe(child);
	const content = new MutationObserver(() => {
		resize?.disconnect();
		resize?.observe(node);
		for (const child of node.children) resize?.observe(child);
		update();
	});
	content.observe(node, { childList: true });
	node.addEventListener('scroll', update, { passive: true });
	update();
	return () => {
		node.removeEventListener('scroll', update);
		resize?.disconnect();
		content.disconnect();
		node.removeAttribute('data-scroll-fade');
		node.removeAttribute('data-scroll-fade-top');
		node.removeAttribute('data-scroll-fade-bottom');
	};
}
