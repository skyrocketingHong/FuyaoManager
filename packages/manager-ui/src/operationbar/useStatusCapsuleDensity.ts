import { useLayoutEffect, type RefObject } from "react";

const measuredNumber = (value: string) => Number.parseFloat(value) || 0;

type CapsuleWidths = { rendered: number; expanded: number; compact: number };

export function compactStatusCapsules(available: number, renderedContent: number, capsules: readonly CapsuleWidths[]) {
  const expandedWidth = capsules.reduce((width, capsule) => width + capsule.expanded - capsule.rendered, renderedContent);
  let remaining = expandedWidth - available - 1;
  const compact = new Set<number>();
  if (remaining <= 0) return compact;

  // Largest savings first uses the fewest icon-only buttons. Keep the same
  // order at every width so expanding a label does not replace a neighbor.
  const candidates = capsules.map((capsule, index) => ({ index, saving: capsule.expanded - capsule.compact }))
    .filter(({ saving }) => saving > 0)
    .sort((left, right) => right.saving - left.saving || left.index - right.index);
  for (const { index, saving } of candidates) {
    compact.add(index);
    remaining -= saving;
    if (remaining <= 0) break;
  }
  return compact;
}

function statusCapsuleWidths(button: HTMLElement): CapsuleWidths | undefined {
  if (button.hasAttribute("data-capsule-icon-only") || button.querySelector(".speaker-audio-activity") ||
      button.matches('[data-capsule-stage="status"], [data-capsule-stage="active"]')) return;
  const icon = button.querySelector(":scope > .status-trigger-icon");
  const details = button.querySelector(":scope > .status-trigger-details");
  if (!icon || !details) return;
  const style = getComputedStyle(button);
  const compact = measuredNumber(style.getPropertyValue("--topbar-control-height")) || 32;
  const rendered = button.getBoundingClientRect().width;
  const target = measuredNumber(style.getPropertyValue("--status-capsule-width"));
  // Use the target width for density decisions as the visible button overshoots it.
  if (target) return { rendered, expanded: target, compact };
  const detailWidth = details.getBoundingClientRect().width;
  if (!detailWidth) return;
  const gap = measuredNumber(style.columnGap);
  const wave = button.querySelector(":scope > .status-trigger-wave");
  const waveWidth = wave ? wave.getBoundingClientRect().width + gap : 0;
  const fallbackPadding = measuredNumber(style.getPropertyValue("--status-trigger-inline-padding"));
  const paddingStart = measuredNumber(style.paddingInlineStart) || fallbackPadding;
  const paddingEnd = measuredNumber(style.paddingInlineEnd) || fallbackPadding;
  const border = measuredNumber(style.borderInlineStartWidth) + measuredNumber(style.borderInlineEndWidth);
  const expanded = icon.getBoundingClientRect().width + detailWidth + waveWidth + gap + paddingStart + paddingEnd + border;
  return { rendered, expanded: Math.max(compact, expanded), compact };
}

export function useStatusCapsuleDensity(areaRef: RefObject<HTMLDivElement | null>, contentRef: RefObject<HTMLDivElement | null>) {
  useLayoutEffect(() => {
    const area = areaRef.current, content = contentRef.current;
    const toolbar = area?.closest<HTMLElement>(".topbar");
    const island = content?.closest<HTMLElement>(".topbar-island");
    if (!area || !content || !toolbar || !island) return;
    const measure = () => {
      const limitStyle = getComputedStyle(area).maxInlineSize;
      const toolbarStyle = getComputedStyle(toolbar);
      const toolbarWidth = toolbar.clientWidth - measuredNumber(toolbarStyle.paddingInlineStart) - measuredNumber(toolbarStyle.paddingInlineEnd);
      if (toolbarWidth <= 0) return;
      const maxWidth = Number.parseFloat(limitStyle);
      const limit = !Number.isFinite(maxWidth) ? toolbarWidth :
        limitStyle.endsWith("%") ? toolbarWidth * maxWidth / 100 : maxWidth;
      const reserved = Math.max(0, area.getBoundingClientRect().width - island.getBoundingClientRect().width);
      const buttons = content.querySelectorAll<HTMLElement>(".status-trigger");
      const candidates = Array.from(buttons).flatMap((button) => {
        const widths = statusCapsuleWidths(button);
        return widths ? [{ button, widths }] : [];
      });
      const compact = compactStatusCapsules(limit - reserved, content.getBoundingClientRect().width, candidates.map(({ widths }) => widths));
      const compactButtons = new Set(candidates.filter((_, index) => compact.has(index)).map(({ button }) => button));
      for (const button of buttons) button.toggleAttribute("data-capsule-compact", compactButtons.has(button));
    };
    let frame = 0;
    const schedule = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => { frame = 0; measure(); });
    };
    const resize = new ResizeObserver(schedule);
    [area, toolbar, island, content].forEach((element) => resize.observe(element));
    let observed = new Set<Element>();
    const observeDetails = () => {
      const next = new Set<Element>(content.querySelectorAll(".status-trigger-details"));
      for (const element of observed) if (!next.has(element)) resize.unobserve(element);
      for (const element of next) if (!observed.has(element)) resize.observe(element);
      observed = next;
      schedule();
    };
    const mutation = new MutationObserver(observeDetails);
    mutation.observe(content, { childList: true, subtree: true, attributes: true,
      attributeFilter: ["data-capsule-icon-only", "data-capsule-stage"] });
    observeDetails();
    measure();
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      mutation.disconnect();
      for (const button of content.querySelectorAll("[data-capsule-compact]")) button.removeAttribute("data-capsule-compact");
    };
  }, [areaRef, contentRef]);
}
