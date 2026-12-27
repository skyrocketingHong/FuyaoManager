import { Tooltip } from "antd";
import { useEffect, useState, type RefObject } from "react";

const choice = ".ant-select-item-option,.ant-select-single .ant-select-content,.ant-select-selection-item";
const parts = ".option-label > span:first-child,.option-label-secondary,.option-item-primary,.option-item-secondary,.option-item-description,.ant-select-item-option-content,.ant-select-placeholder,.ant-select-selection-item-content";

// Ant owns the option nodes (including recycled rows) and keeps keyboard focus on the input.
// Anchor one hint to the active label. Never read the input value or change selection.
export function useSelectHints(scope?: RefObject<HTMLElement | null>) {
  const [hint, setHint] = useState<{ row: HTMLElement; text: string; rect: DOMRect; font: string; rtl: boolean }>();
  useEffect(() => {
    if (!hint) return;
    const target = hint.row;
    const changes = new MutationObserver(() => {
      if (!target.isConnected || target.textContent !== initial) setHint(undefined);
    });
    const initial = target.textContent;
    changes.observe(target, { subtree: true, childList: true, characterData: true });
    const size = new ResizeObserver(() => { if (!target.isConnected || !target.clientWidth) setHint(undefined); });
    size.observe(target);
    return () => { changes.disconnect(); size.disconnect(); };
  }, [hint]);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>, frame = 0, warm = 0;
    let active: HTMLElement | undefined, pressed: HTMLElement | undefined;
    let keyboard = false;
    const close = () => {
      clearTimeout(timer);
      if (active) {
        warm = performance.now() + 400;
        active = undefined;
        setHint(undefined);
      }
    };
    function find(target: EventTarget | null) {
      if (!(target instanceof Element)) return;
      return target.closest<HTMLElement>(choice) ??
        target.closest(".ant-select-single")?.querySelector<HTMLElement>(".ant-select-content") ?? undefined;
    }
    function request(row: HTMLElement | undefined, mode: "touch" | "focus" | "hover") {
      close();
      if (!row || row.closest(".ui-skin-scope") !== (scope?.current ?? null)) return;
      const full = row.querySelector<HTMLElement>("[data-choice-full]")?.dataset.choiceFull;
      const fields = [...row.querySelectorAll(".option-item-primary,.option-item-secondary,.option-item-status,.option-item-description")];
      const text = full ?? (fields.length ? fields.map(field => field.textContent).join(" ") : row.textContent?.trim());
      if (!text) return;
      // Ant supplies a native title even on fitting rows. Retain distinct authored explanations.
      if (row.title && (row.title === text || text.includes(row.title))) row.removeAttribute("title");
      const label = [...row.querySelectorAll<HTMLElement>(parts), row].find(node =>
        node.clientWidth && node.scrollWidth > node.clientWidth);
      if (!label && (!full || full === row.textContent?.trim())) return;
      const anchor = label ?? row;
      const show = () => {
        if (!anchor.isConnected || !anchor.clientWidth) return;
        active = row;
        if (mode === "touch") pressed = row;
        const style = getComputedStyle(anchor);
        setHint({ row, text, rect: anchor.getBoundingClientRect(), font: style.font, rtl: style.direction === "rtl" });
      };
      if (mode === "focus" || (mode === "hover" && performance.now() < warm)) show();
      else timer = setTimeout(show, mode === "touch" ? 450 : 380);
    }
    const controller = new AbortController();
    const options = { signal: controller.signal, capture: true };
    document.addEventListener("pointermove", e => {
      if (!keyboard || e.pointerType === "touch") return;
      keyboard = false;
      const row = find(e.target);
      if (row !== active) request(row, "hover");
    }, options);
    document.addEventListener("pointerover", e => {
      if (!keyboard && e.pointerType !== "touch" && find(e.target) !== find(e.relatedTarget)) request(find(e.target), "hover");
    }, options);
    document.addEventListener("pointerout", e => {
      if (!keyboard && e.pointerType !== "touch" && find(e.target) !== find(e.relatedTarget)) close();
    }, options);
    document.addEventListener("focusin", e => request(find(e.target), "focus"), options);
    document.addEventListener("focusout", close, options);
    document.addEventListener("keydown", e => {
      close();
      if (!(e.target instanceof HTMLElement) || !e.target.closest(".ant-select") || !["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
      keyboard = true;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const id = (e.target as HTMLElement).getAttribute("aria-controls");
        const popup = id && document.getElementById(id)?.closest(".ant-select-dropdown");
        if (popup) request(popup.querySelector<HTMLElement>(".ant-select-item-option-active") ?? undefined, "focus");
      });
    }, options);
    document.addEventListener("pointerdown", e => {
      keyboard = false;
      pressed = undefined;
      close();
      if (e.pointerType === "touch") request(find(e.target), "touch");
    }, options);
    document.addEventListener("pointerup", e => { if (e.pointerType === "touch") clearTimeout(timer); }, options);
    document.addEventListener("pointercancel", close, options);
    document.addEventListener("click", e => {
      if (pressed && pressed === find(e.target) && e.detail) {
        e.preventDefault();
        e.stopPropagation();
      }
      pressed = undefined;
    }, options);
    document.addEventListener("scroll", close, options);
    window.addEventListener("resize", close, options);
    return () => { controller.abort(); clearTimeout(timer); cancelAnimationFrame(frame); };
  }, [scope]);
  if (!hint) return null;
  const { rect, text, font, rtl } = hint;
  return <Tooltip open fresh trigger={[]} placement={rtl ? "topRight" : "topLeft"} motion={{ motionName: "" }}
    styles={{ root: { pointerEvents: "none", maxWidth: "min(34rem, calc(100dvw - 16px))" } }}
    title={<span style={{ font, overflowWrap: "anywhere" }}>{text}</span>}>
    <span aria-hidden="true" style={{ position: "fixed", pointerEvents: "none", left: rect.left, top: rect.top, width: rect.width, height: rect.height }} />
  </Tooltip>;
}
