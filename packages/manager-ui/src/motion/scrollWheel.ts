export function horizontalWheelDistance(vertical: number, horizontal: number, mode: number, width: number) {
  if (Math.abs(horizontal) >= Math.abs(vertical)) return 0;
  if (mode === 1) return vertical * 16;
  return vertical * (mode === 2 ? width : 1);
}

export function scrollHorizontallyOnWheel(element: HTMLElement, event: WheelEvent) {
  if (event.defaultPrevented || !event.cancelable || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const maximum = element.scrollWidth - element.clientWidth;
  // Read deltaMode before the deltas: some browsers report different units if it was not read first.
  const mode = event.deltaMode;
  const delta = horizontalWheelDistance(event.deltaY, event.deltaX, mode, element.clientWidth);
  if (maximum <= 1 || !delta) return;
  const rtl = element.scrollLeft < 0 || (typeof getComputedStyle === "function" && getComputedStyle(element).direction === "rtl");
  const position = rtl ? -element.scrollLeft : element.scrollLeft;
  const next = (rtl ? -1 : 1) * Math.max(0, Math.min(maximum, position + delta));
  if (Math.abs(next - element.scrollLeft) < 1) return;
  event.preventDefault();
  element.scrollLeft = next;
}
