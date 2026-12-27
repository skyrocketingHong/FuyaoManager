type SelectionRect = Pick<DOMRectReadOnly, "x" | "y" | "width" | "height">;
const reducedMotion = "(prefers-reduced-motion: reduce)";
const narrowScreen = "(width < 992px)";

function selectionTransform(from: SelectionRect, to: SelectionRect) {
  return `translate3d(${from.x - to.x}px, ${from.y - to.y}px, 0) scale(${from.width / to.width}, ${from.height / to.height})`;
}

export function animateSelection(indicator: HTMLElement, from: SelectionRect, to: SelectionRect, axis: "x" | "y", keyboard: boolean) {
  const view = indicator.ownerDocument.defaultView;
  if (typeof indicator.animate !== "function" || view?.matchMedia("(forced-colors: active)").matches) return;
  const scope = indicator.closest?.<HTMLElement>("[data-ui-skin]");
  if (scope?.matches("[data-ui-reduced-motion],[data-glass-still]")) return;
  if (view?.matchMedia(reducedMotion).matches) {
    return indicator.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150, easing: "ease-out" });
  }
  if (!from.width || !from.height || !to.width || !to.height || from[axis] === to[axis]) return;

  // 前缘先行，后缘随后收拢。框的尺寸由 transform 插值，标签和点击区域保持原位。
  const horizontal = axis === "x";
  const offset = to[axis] - from[axis];
  const length = horizontal ? to.width : to.height;
  const settings = scope?.style;
  const amplitude = parseFloat(settings?.getPropertyValue("--selection-stretch") ?? "");
  const stretch = Math.min(Math.abs(offset) * 0.35, length * (Number.isFinite(amplitude) ? amplitude : 0.6));
  const width = horizontal ? to.width + stretch : to.width * 0.85;
  const height = horizontal ? to.height * 0.85 : to.height + stretch;
  const middle = {
    x: (from.x + to.x) / 2 + (from.width + to.width) / 4 - width / 2,
    y: (from.y + to.y) / 2 + (from.height + to.height) / 4 - height / 2,
    width,
    height,
  };
  const duration = parseFloat(settings?.getPropertyValue("--selection-duration") ?? "") ||
    (view?.matchMedia(narrowScreen).matches ? 420 : 280);
  return indicator.animate([
    { transform: selectionTransform(from, to) },
    { transform: selectionTransform(middle, to), offset: 0.46 },
    { transform: "none" },
  ], { duration: keyboard ? duration * 0.75 : duration, easing: "ease-in-out" });
}
