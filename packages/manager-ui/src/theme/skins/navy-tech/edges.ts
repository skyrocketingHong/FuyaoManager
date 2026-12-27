export function trackEdges(root: HTMLElement) {
  if (!window.matchMedia?.("(hover: hover)").matches) return;
  let pending = 0;
  function track(event: PointerEvent) {
    if (pending || event.pointerType !== "mouse" || !(event.target instanceof Element)) return;
    const card = event.target.closest<HTMLElement>(".standard-card,.panel,.table-panel-content");
    if (!card || card.closest("[data-ui-skin]") !== root || root.hasAttribute("data-tech-idle")) return;
    pending = requestAnimationFrame(() => {
      pending = 0;
      const rect = card.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      card.style.setProperty("--tech-edge-x", (4 - 8 * (event.clientX - rect.left) / rect.width).toFixed(1) + "px");
      card.style.setProperty("--tech-edge-y", (4 - 8 * (event.clientY - rect.top) / rect.height).toFixed(1) + "px");
    });
  }
  root.addEventListener("pointermove", track, { passive: true });
  return () => {
    root.removeEventListener("pointermove", track);
    if (pending) cancelAnimationFrame(pending);
  };
}
