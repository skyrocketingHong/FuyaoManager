export const READING_SCROLL = { pixelsPerSecond: 18, gap: 24 } as const;

export function readingScrollGeometry(textWidth: number, availableWidth: number) {
  if (
    !Number.isFinite(textWidth) ||
    !Number.isFinite(availableWidth) ||
    availableWidth <= 0 ||
    textWidth - availableWidth <= 1
  )
    return null;
  const distance = textWidth + READING_SCROLL.gap;
  return { distance, duration: (distance / READING_SCROLL.pixelsPerSecond) * 1000 };
}

interface ReadingState {
  viewport: HTMLElement;
  visible: boolean;
  hovered: boolean;
  focused: boolean;
  animation?: Animation;
  overlay?: HTMLSpanElement;
  track?: HTMLSpanElement;
  signature?: string;
  title?: string;
  releaseHover: () => void;
}

const excluded =
  "input,textarea,select,option,script,style,svg,canvas,pre,.ant-notification,.ant-message,[contenteditable]:not([contenteditable='false']),[data-overflow-skip],[data-overflow-overlay]";
const clipping = new Set(["hidden", "clip"]);

const menuText = ".platform-select-popup :is(.ant-select-item-option-content, .topbar-capsule-option, .option-item-primary, .option-item-secondary, .option-item-description), .ant-select-single :is(.ant-select-content,.ant-select-placeholder,.option-label > span:first-child,.option-label-secondary), .ant-select-selection-item-content";

// Ant Design writes the measured trigger width to width or minWidth. Never
// measure the resized menu itself, which would feed its width back into sizing.
export function selectMenuWidth(trigger: number, longest: number, average: number) {
  return trigger >= longest ? trigger : average;
}

function sizeMenu(menu: HTMLElement) {
  const style = menu.style;
  const trigger = Number.parseFloat(style.width || style.minWidth);
  const longest = Number.parseFloat(style.getPropertyValue("--select-longest"));
  const average = Number.parseFloat(style.getPropertyValue("--select-average"));
  if (!Number.isFinite(trigger) || !Number.isFinite(longest) || !Number.isFinite(average)) {
    menu.removeAttribute("data-select-sized");
    if (style.getPropertyValue("--select-width")) style.removeProperty("--select-width");
    return;
  }
  const width = selectMenuWidth(trigger, longest, average) + "px";
  if (style.getPropertyValue("--select-width") !== width) style.setProperty("--select-width", width);
  menu.toggleAttribute("data-select-sized", true);
}

// Keep React's text nodes in place; the disposable visual copy never owns DOM identity.
export function observeOverflowText(root: HTMLElement, menusOnly = false) {
  const states = new Map<HTMLElement, ReadingState>();
  const dirty = new Set<HTMLElement>();
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  const hover = window.matchMedia("(hover: hover) and (pointer: fine)");
  let frame = 0;
  let destroyed = false;

  function pause(state: ReadingState) {
    if (document.hidden || reduce.matches || !state.visible || state.hovered || state.focused)
      state.animation?.pause();
    else state.animation?.play();
  }
  function removeVisual(state: ReadingState) {
    state.animation?.cancel();
    state.animation = undefined;
    state.overlay?.remove();
    state.overlay = undefined;
    state.track = undefined;
    state.signature = undefined;
    state.viewport.removeAttribute("data-overflow-scrolling");
    state.viewport.removeAttribute("data-overflow-positioned");
    state.viewport.style.removeProperty("--overflow-ink");
    if (state.title !== undefined && state.viewport.title === state.title)
      state.viewport.removeAttribute("title");
    state.title = undefined;
  }
  function forget(state: ReadingState) {
    removeVisual(state);
    state.viewport.removeAttribute("data-select-clipped");
    resize.unobserve(state.viewport);
    intersection?.unobserve(state.viewport);
    state.releaseHover();
    states.delete(state.viewport);
  }
  function textNodes(viewport: HTMLElement) {
    return [...viewport.childNodes].filter(
      (node): node is Text => node.nodeType === Node.TEXT_NODE,
    );
  }
  function eligible(viewport: HTMLElement) {
    if (viewport.closest(excluded)) return false;
    if (viewport.matches(menuText)) return true;
    if ([...viewport.children].some((child) => !child.hasAttribute("data-overflow-overlay")))
      return false;
    return textNodes(viewport).some((node) => node.data.trim());
  }
  const measured = new WeakSet<HTMLElement>();
  function schedule(viewport: HTMLElement) {
    if (destroyed || (menusOnly && !viewport.matches(menuText))) return;
    const menu = viewport.closest<HTMLElement>(".platform-select-popup");
    if (menu && !measured.has(menu)) {
      measured.add(menu);
      content.observe(menu, { attributes: true, attributeFilter: ["style", "class"] });
      sizeMenu(menu);
    }
    dirty.add(viewport);
    if (!frame) frame = requestAnimationFrame(flush);
  }
  function discover(node: Node) {
    if (menusOnly && node instanceof Element && !node.closest(".platform-select-popup,.ant-select")) {
      for (const item of node.querySelectorAll<HTMLElement>(menuText)) schedule(item);
      return;
    }
    if (node instanceof HTMLElement && !node.closest(excluded)) schedule(node);
    if (node.nodeType === Node.TEXT_NODE) {
      if (node.parentElement) schedule(node.parentElement);
      return;
    }
    if (!(node instanceof Element) || node.closest(excluded)) return;
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT, {
      acceptNode(text) {
        return text.textContent?.trim() && !text.parentElement?.closest(excluded)
          ? NodeFilter.FILTER_ACCEPT
          : NodeFilter.FILTER_REJECT;
      },
    });
    while (walker.nextNode()) {
      const parent = walker.currentNode.parentElement;
      if (parent) schedule(parent);
    }
  }
  function observe(viewport: HTMLElement): ReadingState {
    const state: ReadingState = {
      viewport,
      visible: false,
      hovered: false,
      focused: false,
      releaseHover: () => {},
    };
    const target = viewport.closest("button,a,[tabindex]") ?? viewport;
    state.focused = target.contains(document.activeElement);
    state.hovered = hover.matches && target.matches(":hover");
    const enter = () => {
      state.hovered = hover.matches;
      pause(state);
    };
    const leave = () => {
      state.hovered = false;
      pause(state);
    };
    const focus = () => {
      state.focused = true;
      pause(state);
    };
    const blur = () => {
      state.focused = false;
      pause(state);
    };
    target.addEventListener("pointerenter", enter);
    target.addEventListener("pointerleave", leave);
    target.addEventListener("focusin", focus);
    target.addEventListener("focusout", blur);
    state.releaseHover = () => {
      target.removeEventListener("pointerenter", enter);
      target.removeEventListener("pointerleave", leave);
      target.removeEventListener("focusin", focus);
      target.removeEventListener("focusout", blur);
    };
    states.set(viewport, state);
    resize.observe(viewport);
    intersection?.observe(viewport);
    return state;
  }
  function flush() {
    frame = 0;
    if (destroyed) return;
    const pending = [...dirty];
    dirty.clear();
    for (const [viewport, state] of states) {
      if (!viewport.isConnected) forget(state);
    }
    // Read the authored color and geometry before applying the transparent original.
    for (const viewport of pending) viewport.removeAttribute("data-overflow-scrolling");
    const readings = pending.map((viewport) => {
      if (!viewport.isConnected || !eligible(viewport)) return { viewport };
      const style = getComputedStyle(viewport);
      const explicit = viewport.matches(menuText) || viewport.hasAttribute("data-overflow-label");
      if (
        style.display === "inline" ||
        (!explicit && (!clipping.has(style.overflowX) || style.whiteSpace !== "nowrap"))
      )
        return { viewport };
      const state = states.get(viewport) ?? observe(viewport);
      if (viewport.matches(menuText)) {
        return { viewport, selectClipped: viewport.clientWidth > 0 && viewport.scrollWidth > viewport.clientWidth };
      }
      const nodes = textNodes(viewport);
      const text = nodes.map((node) => node.data).join("");
      const range = document.createRange();
      range.setStart(nodes[0], 0);
      range.setEnd(nodes[nodes.length - 1], nodes[nodes.length - 1].length);
      const scale = viewport.offsetWidth
        ? viewport.getBoundingClientRect().width / viewport.offsetWidth
        : 1;
      const textWidth = scale > 0 ? range.getBoundingClientRect().width / scale : 0;
      const left = Number.parseFloat(style.paddingLeft) || 0;
      const right = Number.parseFloat(style.paddingRight) || 0;
      const geometry = readingScrollGeometry(textWidth, viewport.clientWidth - left - right);
      return { viewport, state, text, textWidth, style, left, right, geometry };
    });
    for (const reading of readings) {
      const { viewport, state, text, style, left, right, geometry } = reading;
      viewport.toggleAttribute("data-select-clipped", !!reading.selectClipped);
      if (!state || !geometry || reduce.matches || !viewport.animate) {
        const previous = states.get(viewport);
        if (previous) removeVisual(previous);
        continue;
      }
      const signature = [
        text,
        geometry.distance,
        reading.textWidth,
        viewport.clientWidth,
        style!.color,
        style!.font,
        left,
        right,
      ].join("|");
      const previousTime =
        typeof state.animation?.currentTime === "number" ? state.animation.currentTime : 0;
      const previousDuration = Number(state.animation?.effect?.getTiming().duration) || 0;
      const phase = previousDuration > 0 ? (previousTime % previousDuration) / previousDuration : 0;
      if (!state.overlay?.isConnected || signature !== state.signature) {
        const sameWidth = state.track?.dataset.distance === String(geometry.distance);
        state.animation?.cancel();
        state.overlay?.remove();
        const overlay = document.createElement("span");
        overlay.dataset.overflowOverlay = "";
        overlay.setAttribute("aria-hidden", "true");
        overlay.setAttribute("inert", "");
        overlay.style.inset = `${style!.paddingTop} ${right}px ${style!.paddingBottom} ${left}px`;
        const track = document.createElement("span");
        track.dataset.overflowTrack = "";
        track.dataset.distance = String(geometry.distance);
        track.style.gap = `${geometry.distance - reading.textWidth!}px`;
        for (let index = 0; index < 2; index++) {
          const copy = document.createElement("span");
          copy.textContent = text!;
          track.append(copy);
        }
        overlay.append(track);
        viewport.append(overlay);
        state.overlay = overlay;
        state.track = track;
        state.animation = track.animate(
          [{ transform: "translateX(0)" }, { transform: `translateX(-${geometry.distance}px)` }],
          {
            duration: geometry.duration,
            iterations: Infinity,
            easing: "linear",
          },
        );
        if (sameWidth) state.animation.currentTime = phase * geometry.duration;
        state.signature = signature;
      }
      if (style!.position === "static") viewport.dataset.overflowPositioned = "";
      viewport.style.setProperty("--overflow-ink", style!.color);
      viewport.dataset.overflowScrolling = "";
      if (!viewport.hasAttribute("title") || state.title !== undefined) {
        viewport.title = text!;
        state.title = text;
      }
      pause(state);
    }
  }
  const resize = new ResizeObserver((entries) => {
    for (const entry of entries) schedule(entry.target as HTMLElement);
  });
  const intersection = typeof IntersectionObserver === "function" ? new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const state = states.get(entry.target as HTMLElement);
      if (state) {
        state.visible = entry.isIntersecting;
        pause(state);
      }
    }
  }) : undefined;
  const content = new MutationObserver((records) => {
    for (const record of records) {
      const element =
        record.target instanceof Element ? record.target : record.target.parentElement;
      if (element?.closest("[data-overflow-overlay]")) continue;
      if (record.attributeName === "style" && element instanceof HTMLElement && measured.has(element)) sizeMenu(element);
      else if (record.type === "characterData") discover(record.target);
      else if (record.type === "childList") {
        if (record.target instanceof HTMLElement) schedule(record.target);
        for (const node of record.addedNodes) discover(node);
      } else if (
        record.attributeName === "class" ||
        record.attributeName === "data-theme" ||
        record.attributeName === "data-appearance"
      ) {
        if (element instanceof HTMLElement) discover(element);
      }
    }
  });
  content.observe(root, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ["class", "data-theme", "data-appearance"],
  });
  const theme = new MutationObserver(() => discover(root));
  theme.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["class", "style"],
  });
  const visibility = () => {
    for (const state of states.values()) pause(state);
  };
  const motion = () => {
    for (const viewport of states.keys()) schedule(viewport);
  };
  const resized = () => {
    for (const viewport of states.keys()) schedule(viewport);
  };
  document.addEventListener("visibilitychange", visibility);
  reduce.addEventListener("change", motion);
  window.addEventListener("resize", resized);
  const fonts = () => {
    for (const viewport of states.keys()) schedule(viewport);
  };
  document.fonts?.addEventListener("loadingdone", fonts);
  discover(root);
  return () => {
    destroyed = true;
    cancelAnimationFrame(frame);
    content.disconnect();
    theme.disconnect();
    resize.disconnect();
    intersection?.disconnect();
    for (const state of states.values()) {
      removeVisual(state);
      state.releaseHover();
    }
    states.clear();
    dirty.clear();
    document.removeEventListener("visibilitychange", visibility);
    reduce.removeEventListener("change", motion);
    window.removeEventListener("resize", resized);
    document.fonts?.removeEventListener("loadingdone", fonts);
  };
}
