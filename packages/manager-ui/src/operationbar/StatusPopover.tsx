import { Button, Popover } from "antd";
import { createPortal } from "react-dom";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import {
  animatePillTransform, collapsedPillTransform, expandedPillTransform, measurePillAttachment, rebasePillTransform,
  pillMotionDuration, untransformedPillRect, type PillRect, type PillTransform,
} from "./pillMotion";
import { StatusTriggerEffects, type StatusCapsuleEffect } from "./StatusTriggerEffects";
import { statusCapsuleStage, type CapsuleProgress } from "./statusCapsuleStage";
import { VersionCapsuleContext } from "./versionCapsule";
import {
  animatePillBounds, collapsedPillTransform as versionTransform, pillMotionDuration as versionDuration, rebasePillBounds,
} from "../motion/pillBounds";
import "./statusPopover.css";
import "./statusCapsuleMorph.css";
import "../styles/version-capsule.css";

export type { CapsuleProgress } from "./statusCapsuleStage";

const popoverPlacements = {
  bottomLeft: { points: ["tl", "bl"], offset: [0, 8], overflow: { adjustX: true, adjustY: true, shiftX: true, shiftY: true } },
  bottomRight: { points: ["tr", "br"], offset: [0, 8], overflow: { adjustX: true, adjustY: true, shiftX: true, shiftY: true } },
  topLeft: { points: ["bl", "tl"], offset: [0, -8], overflow: { adjustX: true, adjustY: true, shiftX: true, shiftY: true } },
  topRight: { points: ["br", "tr"], offset: [0, -8], overflow: { adjustX: true, adjustY: true, shiftX: true, shiftY: true } },
};

const attachedPopoverPlacements = {
  bottomLeft: { points: ["tl", "bl"], offset: [0, 8], overflow: { adjustX: false, adjustY: true, shiftX: true, shiftY: true } },
  bottomRight: { points: ["tr", "br"], offset: [0, 8], overflow: { adjustX: false, adjustY: true, shiftX: true, shiftY: true } },
  topLeft: { points: ["bl", "tl"], offset: [0, -8], overflow: { adjustX: false, adjustY: true, shiftX: true, shiftY: true } },
  topRight: { points: ["br", "tr"], offset: [0, -8], overflow: { adjustX: false, adjustY: true, shiftX: true, shiftY: true } },
};

const flowPopoverPlacements = {
  bottomLeft: { points: ["tl", "bl"], offset: [0, 8], overflow: { adjustX: true, shiftX: true } },
  bottomRight: { points: ["tr", "br"], offset: [0, 8], overflow: { adjustX: true, shiftX: true } },
};

// A scoped catalog preview may choose a different level from the surrounding shell.
function motionSuppressed(button: HTMLElement | null) {
  const root = button?.ownerDocument.documentElement;
  const skin = button?.closest<HTMLElement>("[data-ui-skin]");
  return root?.hasAttribute("data-tech-idle") || skin?.hasAttribute("data-ui-reduced-motion") ||
    skin?.hasAttribute("data-tech-idle") || skin?.dataset.uiEffects === "static";
}

function reducedMotion() {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function currentPillTransform(surface: HTMLElement): PillTransform {
  const transform = getComputedStyle(surface).transform;
  if (!transform || transform === "none" || typeof DOMMatrixReadOnly !== "function") return expandedPillTransform;
  const { a: scaleX, d: scaleY, e: x, f: y } = new DOMMatrixReadOnly(transform);
  return scaleX > 0 && scaleY > 0 && [x, y, scaleX, scaleY].every(Number.isFinite)
    ? { x, y, scaleX, scaleY } : expandedPillTransform;
}

function samePillRect(a: PillRect, b: PillRect) {
  return Math.abs(a.left - b.left) < 0.25 && Math.abs(a.top - b.top) < 0.25 &&
    Math.abs(a.width - b.width) < 0.25 && Math.abs(a.height - b.height) < 0.25;
}

function travel(from: PillTransform, to: PillTransform, layout: PillRect) {
  return Math.max(Math.abs(from.x - to.x) / layout.width, Math.abs(from.y - to.y) / layout.height,
    Math.abs(from.scaleX - to.scaleX), Math.abs(from.scaleY - to.scaleY));
}

function animateVersionDetails(surface: HTMLElement, body: HTMLElement | null, displayed: PillRect | undefined,
  trigger: PillRect, layout: PillRect, closing: boolean, duration: number, opacity: number, bodyOpacity: number) {
  const panel = animatePillBounds(surface, displayed, trigger, layout, closing, duration, opacity);
  if (!panel || !body) return panel;
  // The same opacity always maps to the same offset, including a reversal during the fade.
  const shift = layout.top < trigger.top ? 4 : -4;
  const frame = (alpha: number) => ({ opacity: alpha, transform: `translateY(${shift * (1 - alpha)}px)` });
  try {
    const text = body.animate([frame(bodyOpacity), frame(closing ? 0 : 1)], {
      duration: closing ? duration * 0.7 : duration, easing: "ease-out", fill: "both",
    });
    return { finished: panel.finished, cancel: () => { text.cancel(); panel.cancel(); } };
  } catch {
    panel.cancel();
  }
}

export function StatusPopover({ open, onOpenChange, onRequestClose, onTriggerClose, triggerRef, attachmentRef, retainFocusedContent, forceRender, label,
  icon, iconOnly, children, content, className = "", disabled, placement = "bottomRight", effect, activity, flowContent = false,
  morphActivity = false, morphReady = true }: {
  open: boolean;
  // 第二个参数说明收起是否出自操作员（点触发按钮、Esc 或面板内的关闭）；弹层之外的点击引起的
  // 顺带收起为 false。
  onOpenChange: (open: boolean, dismissed?: boolean) => void;
  onRequestClose?: (close: () => void) => void;
  onTriggerClose?: () => void;
  triggerRef?: RefObject<HTMLButtonElement | null>;
  attachmentRef?: RefObject<HTMLElement | null>;
  retainFocusedContent?: boolean;
  forceRender?: boolean;
  label: string;
  icon?: ReactNode;
  iconOnly?: boolean;
  children: ReactNode;
  content: ReactNode | ((close: () => void, visible: boolean) => ReactNode);
  className?: string;
  disabled?: boolean;
  placement?: "bottomLeft" | "bottomRight" | "topLeft" | "topRight";
  effect?: StatusCapsuleEffect;
  activity?: CapsuleProgress;
  flowContent?: boolean;
  morphActivity?: boolean;
  morphReady?: boolean;
}) {
  const id = useId();
  const versionCapsule = className.split(/\s+/).includes("version-capsule");
  const sidebarVersion = versionCapsule && placement === "topLeft" && !attachmentRef;
  const triggerLabel = activity ? `${label}，${activity.title}，${activity.status}，${activity.progress}%` : label;
  const capsuleStage = morphActivity && morphReady ? statusCapsuleStage(activity) : undefined;
  const defaultTrigger = useRef<HTMLButtonElement>(null);
  const trigger = triggerRef ?? defaultTrigger;
  const activation = useRef(false);
  const keyboardMotion = useRef(false);
  const touchMotion = useRef<boolean | undefined>(undefined);
  const panelFocused = useRef(false);
  const [panel, setPanel] = useState<HTMLElement | null>(null);
  const surface = panel?.closest<HTMLElement>(".status-popover-surface");
  const motion = useRef<{ animation: NonNullable<ReturnType<typeof animatePillTransform>>;
    layout: PillRect; duration: number; closing: boolean; surface: HTMLElement }>(undefined);
  const [visible, setVisible] = useState(open);
  const [aligned, setAligned] = useState(false);
  const closing = !open && visible;
  const presenting = open || closing;
  const retained = retainFocusedContent && !open && !closing;
  const cancel = useCallback(() => {
    const active = motion.current;
    motion.current = undefined;
    active?.animation.cancel();
    active?.surface.removeAttribute("data-status-popover-motion");
  }, []);
  useEffect(() => {
    if (!presenting) return;
    const preference = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : undefined;
    const onPreference = () => {
      if (!preference?.matches && !motionSuppressed(trigger.current)) return;
      if (motion.current?.closing) setVisible(false);
      cancel();
    };
    preference?.addEventListener?.("change", onPreference);
    const button = trigger.current;
    const observer = typeof MutationObserver === "function" && button ? new MutationObserver(onPreference) : undefined;
    if (button && observer) {
      const root = button.ownerDocument.documentElement;
      observer.observe(root, { attributes: true, attributeFilter: ["data-tech-idle", "data-ui-reduced-motion", "data-ui-effects"] });
      const preview = button.closest("[data-ui-skin]");
      if (preview) observer.observe(preview, { attributes: true, attributeFilter: ["data-ui-effects", "data-ui-skin", "data-ui-reduced-motion", "data-tech-idle"] });
    }
    return () => { cancel(); observer?.disconnect(); preference?.removeEventListener?.("change", onPreference); };
  }, [cancel, presenting, trigger]);
  useLayoutEffect(() => {
    if (open) setVisible(true);
    else if (!visible) setAligned(false);
  }, [open, visible]);

  useLayoutEffect(() => {
    const button = trigger.current;
    const preferred = attachmentRef?.current ?? button;
    const versionTiming = sidebarVersion && button && presenting
      ? versionDuration(touchMotion.current ?? button.ownerDocument.defaultView?.matchMedia("(pointer: coarse)").matches ?? false,
          keyboardMotion.current, closing)
      : undefined;
    if (versionTiming !== undefined) button?.style.setProperty("--version-duration", `${versionTiming}ms`);
    if (!presenting || !surface || !panel || !preferred) {
      cancel();
      if (closing) setVisible(false);
      return;
    }

    const popup = surface.closest<HTMLElement>(".status-popover");
    const body = panel.querySelector<HTMLElement>(".status-popover-motion-body");
    const joint = panel.querySelector<HTMLElement>(".status-popover-joint");
    const owner = panel.ownerDocument;
    const viewport = owner.documentElement;
    const view = owner.defaultView;
    if (closing && !retainFocusedContent && (panel.contains(owner.activeElement) || panelFocused.current && owner.activeElement === owner.body))
      button?.focus({ preventScroll: true });
    if (closing) panelFocused.current = false;
    let paintedOrigin: HTMLElement | undefined;
    let lastLayout: PillRect | undefined;
    let lastOrigin: PillRect | undefined;
    let lastAnchor: HTMLElement | undefined;
    let viewportWidth = viewport.clientWidth;
    let viewportHeight = viewport.clientHeight;
    const clearOrigin = () => {
      if (paintedOrigin?.dataset.statusPopoverAttachmentOwner === id) {
        delete paintedOrigin.dataset.statusPopoverAttachment;
        delete paintedOrigin.dataset.statusPopoverAttachmentOwner;
      }
      paintedOrigin = undefined;
    };
    const clear = () => {
      delete surface.dataset.statusPopoverPanel;
      surface.removeAttribute("data-status-popover-square-left");
      surface.removeAttribute("data-status-popover-square-right");
      clearOrigin();
    };
    const measure = () => {
      const resized = viewportWidth !== viewport.clientWidth || viewportHeight !== viewport.clientHeight;
      if (resized) {
        viewportWidth = viewport.clientWidth;
        viewportHeight = viewport.clientHeight;
        cancel();
        if (closing) { setVisible(false); return; }
      }
      if (popup) {
        const { top, right, bottom, left } = popup.getBoundingClientRect();
        if (right <= 0 || bottom <= 0 || left >= viewport.clientWidth || top >= viewport.clientHeight) {
          if (closing) { cancel(); setVisible(false); }
          return;
        }
      }
      const active = motion.current?.surface === surface ? motion.current : undefined;
      const transform = active ? currentPillTransform(surface) : expandedPillTransform;
      const displayed = surface.getBoundingClientRect();
      const layout = untransformedPillRect(displayed, transform);
      if (layout.width <= 0 || layout.height <= 0) {
        if (closing) { cancel(); setVisible(false); }
        return;
      }
      const radius = Number.parseFloat(getComputedStyle(surface).getPropertyValue("--status-popover-radius")) || 20;
      let origin = preferred;
      let originRect = origin.getBoundingClientRect();
      // Version details float independently. The trigger keeps its own rounded outline.
      let shape = sidebarVersion ? undefined : measurePillAttachment(layout, originRect, radius);
      if (!shape && button && button !== preferred) {
        origin = button;
        originRect = button.getBoundingClientRect();
        shape = measurePillAttachment(layout, originRect, radius);
      }
      const first = !lastLayout;
      if (lastLayout && lastOrigin && lastAnchor === origin && samePillRect(lastLayout, layout) && samePillRect(lastOrigin, originRect)) return;
      lastLayout = layout;
      lastOrigin = originRect;
      lastAnchor = origin;
      if (shape) {
        surface.style.setProperty("--status-joint-left", `${shape.left}px`);
        surface.style.setProperty("--status-joint-width", `${shape.width}px`);
        surface.style.setProperty("--status-joint-gap", `${shape.depth}px`);
        surface.style.setProperty("--status-joint-left-wing", `${shape.leftWing}px`);
        surface.style.setProperty("--status-joint-right-wing", `${shape.rightWing}px`);
        surface.dataset.statusPopoverPanel = shape.side;
        surface.toggleAttribute("data-status-popover-square-left", shape.squareLeft);
        surface.toggleAttribute("data-status-popover-square-right", shape.squareRight);
        if (closing) {
          clearOrigin();
        } else {
          if (paintedOrigin !== origin) clearOrigin();
          paintedOrigin = origin;
          origin.dataset.statusPopoverAttachment = shape.side;
          origin.dataset.statusPopoverAttachmentOwner = id;
        }
      } else clear();
      setAligned(true);
      if (resized || !first && !active) return;
      if (first && open && !panel.contains(panel.ownerDocument.activeElement)) panel.focus({ preventScroll: true });
      const collapsed = sidebarVersion ? versionTransform(layout, originRect) : collapsedPillTransform(layout, originRect);
      const target = closing ? collapsed : expandedPillTransform;
      const from = active ? rebasePillTransform(transform, active.layout, layout)
        : closing ? expandedPillTransform : collapsed;
      const reduce = reducedMotion();
      const initialOpacity = active ? Number.parseFloat(getComputedStyle(surface).opacity) : closing ? 1 : 0;
      const initialBodyOpacity = active && body ? Number.parseFloat(getComputedStyle(body).opacity) : closing ? 1 : 0;
      const duration = active?.closing === closing ? active.duration
        : versionTiming ?? pillMotionDuration(view?.matchMedia("(pointer: coarse)").matches ?? false, keyboardMotion.current, closing);
      keyboardMotion.current = false;
      cancel();
      if (motionSuppressed(button) || !collapsed || !target || !from) {
        if (closing) setVisible(false);
        return;
      }
      const fullTravel = travel(collapsed, expandedPillTransform, layout);
      const remaining = fullTravel > 0 ? travel(from, target, layout) / fullTravel : 1;
      const side: "below" | "above" = shape?.side ?? (layout.top + layout.height / 2 >= originRect.top + originRect.height / 2 ? "below" : "above");
      const animation = sidebarVersion && !reduce
        ? animateVersionDetails(surface, body, active ? rebasePillBounds(displayed, active.layout, layout) : undefined,
            originRect, layout, closing, duration * Math.max(0.35, Math.min(1, remaining)), initialOpacity, initialBodyOpacity)
        : animatePillTransform(surface, body, from, target, {
            reducedMotion: reduce, closing, duration, initialOpacity, initialBodyOpacity, remaining,
            large: layout.width > 520 || layout.height > 360,
            anchor: { side, joint: shape && joint ? joint : undefined },
          });
      if (!animation) {
        if (closing) setVisible(false);
        return;
      }
      const current = { animation, layout, duration, closing, surface };
      motion.current = current;
      surface.setAttribute("data-status-popover-motion", reduce ? "fade" : "transform");
      const finish = () => {
        if (motion.current !== current) return;
        if (closing) setVisible(false);
        else cancel();
      };
      void animation.finished.then(finish, finish);
    };
    measure();
    const position = popup && typeof MutationObserver === "function" ? new MutationObserver(measure) : undefined;
    if (popup) position?.observe(popup, { attributes: true, attributeFilter: ["style", "class"] });
    const size = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : undefined;
    size?.observe(surface);
    size?.observe(preferred);
    if (button && button !== preferred) size?.observe(button);
    view?.addEventListener("resize", measure);
    return () => { position?.disconnect(); size?.disconnect(); view?.removeEventListener("resize", measure); clear(); };
  }, [open, closing, presenting, panel, surface, trigger, attachmentRef, retainFocusedContent, id, cancel, sidebarVersion]);

  function changeOpen(next: boolean, keyboard = activation.current, dismissed = false) {
    if (next === open) return;
    keyboardMotion.current = keyboard;
    onOpenChange(next, dismissed);
  }
  function onEscapeKeyDown(event: KeyboardEvent) {
    if (open && event.key === "Escape" && !event.defaultPrevented) {
      event.stopPropagation();
      const close = () => closeAndFocus(true);
      if (onRequestClose) onRequestClose(close);
      else close();
    }
  }
  function closeAndFocus(keyboard = activation.current) {
    changeOpen(false, keyboard, true);
    trigger.current?.focus({ preventScroll: true });
  }
  // 胶囊里的分隔线由样式绘制，不输出字符；可访问名称统一取上面的 triggerLabel。
  const activityLabel = activity && <span className="status-trigger-activity" aria-hidden="true">
    {!morphActivity && <>
      <span className="status-trigger-activity-title">{activity.title}</span>
      <span className="status-trigger-activity-divider" />
    </>}
    <span className="status-trigger-activity-status">{activity.status}</span>
    <span className="status-trigger-activity-divider" />
    <span className="status-trigger-activity-percent">{activity.progress}%</span>
  </span>;
  const rootClass = retained ? "status-popover status-popover-retained"
    : !presenting ? "status-popover status-popover-closed"
      : aligned ? "status-popover" : "status-popover status-popover-pending";
  function requestChange(next: boolean) {
    const keyboard = activation.current;
    if (!next && open && onRequestClose) onRequestClose(() => changeOpen(false, keyboard));
    else changeOpen(next);
  }
  // 在跨域帧上方接住完整点击。按下时不转移焦点，也不让 Popover 提前在 mousedown 收起。
  const topbar = trigger.current?.closest(".app-topbar-region");
  const region = topbar?.closest("[data-ui-skin]") === trigger.current?.closest("[data-ui-skin]") ? topbar : null;
  return <>
    {presenting && region && createPortal(<div className="status-popover-backdrop" aria-hidden="true"
      onPointerDown={(event) => { event.preventDefault(); event.stopPropagation(); }}
      onClick={(event) => { event.preventDefault(); event.stopPropagation(); requestChange(false); }}
    />, region)}
    <Popover open={open || closing} onOpenChange={requestChange}
    trigger="click" placement={placement} builtinPlacements={flowContent ? flowPopoverPlacements : attachmentRef ? attachedPopoverPlacements : popoverPlacements}
    fresh destroyOnHidden={false} forceRender={forceRender}
    arrow={false} motion={{ motionName: "" }}
    classNames={{ root: rootClass, container: "status-popover-surface",
      content: "status-popover-content-slot" }}
    styles={retained ? {
      // Ant Design normally sets display:none when closed. Keep the focused
      // document in the viewport so browser input polling still runs.
      root: { display: "block", position: "fixed", top: 0, right: "auto", bottom: "auto", left: 0, width: 1, height: 1,
        opacity: 0, overflow: "hidden", pointerEvents: "none" },
    } : undefined}
    content={<section ref={setPanel} role={open ? "dialog" : undefined} tabIndex={open ? -1 : undefined}
      className="status-popover-content" id={id} aria-label={open ? label : undefined}
      inert={!open && !retainFocusedContent} style={!open ? { pointerEvents: "none" } : undefined}
      onFocusCapture={() => { panelFocused.current = true; }}
      onBlurCapture={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) panelFocused.current = false;
      }}
      onKeyDown={onEscapeKeyDown}>
      {!sidebarVersion && <span className="status-popover-joint" aria-hidden="true" />}
      <div className="status-popover-motion-clip">
        <div className="status-popover-motion-body">{typeof content === "function" ? content(() => closeAndFocus(), open || closing) : content}</div>
      </div>
    </section>}>
    <div className="status-trigger-anchor"
      data-status-presenting={presenting ? "" : undefined}
      style={activity ? { "--capsule-progress-color": `var(--status-${activity.tone})` } as CSSProperties : undefined}>
      <Button ref={trigger} disabled={disabled} className={`status-trigger ${className}`} title={triggerLabel} aria-label={triggerLabel} aria-haspopup="dialog" aria-expanded={open}
        data-capsule-stage={capsuleStage}
        data-capsule-icon-only={icon && iconOnly ? "" : undefined}
        aria-controls={open ? id : undefined} onKeyDown={onEscapeKeyDown}
        onPointerDownCapture={sidebarVersion ? (event) => { touchMotion.current = event.pointerType !== "mouse"; } : undefined}
        onMouseDown={onTriggerClose && ((event) => {
          const focused = document.activeElement;
          if (event.nativeEvent.isTrusted && event.button === 0 && focused instanceof HTMLIFrameElement && panel?.contains(focused))
            event.preventDefault();
        })}
        onClickCapture={(event) => {
          activation.current = event.detail === 0;
          queueMicrotask(() => { activation.current = false; });
          if (closing) {
            event.stopPropagation();
            changeOpen(true);
          } else if (open && onTriggerClose && event.nativeEvent.isTrusted) {
            event.stopPropagation();
            onTriggerClose();
            changeOpen(false, undefined, true);
          }
        }}>
        {icon && <span className="status-trigger-icon" aria-hidden="true">{icon}</span>}
        {icon ? <span className="status-trigger-details">{children}{activityLabel}</span>
          : versionCapsule
            ? <VersionCapsuleContext value={true}>{children}</VersionCapsuleContext>
            : children}
        {!icon && activityLabel}
        {capsuleStage === "active" && <span className="status-trigger-wave" aria-hidden="true"><i /><i /><i /><i /></span>}
      </Button>
      <StatusTriggerEffects effect={effect} progress={activity?.progress} tone={activity?.tone} />
    </div>
  </Popover></>;
}
