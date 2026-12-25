import { Button, Tooltip, type ButtonProps } from "antd";
import { useId, useImperativeHandle, useLayoutEffect, useRef, type Ref } from "react";
import { RefreshCw } from "lucide-react";
import { useUiDefaults } from "./hostDefaults";

export type ActionButtonProps = ButtonProps & {
  disabledReason?: string;
  /** "disable" uses a native disabled button inside a focusable hint; "aria" keeps aria-disabled and swallows clicks. */
  blockMode?: "disable" | "aria";
  /** Called right before the consumer onClick runs on an actionable click. */
  onTrigger?: (target: HTMLElement) => void;
  ref?: Ref<HTMLButtonElement | HTMLAnchorElement>;
};

/** 禁用原因可用键盘读取；业务准入仍由调用方和服务端共同校验。 */
export function ActionButton({ disabledReason, disabled, loading, blockMode = "disable", onTrigger, ref, ...props }: ActionButtonProps) {
  const reasonId = useId();
  const ariaBlocked = blockMode === "aria" && !!disabledReason;
  const blocked = !ariaBlocked && (!!disabledReason || !!disabled);
  const element = useRef<HTMLButtonElement | HTMLAnchorElement>(null);
  useImperativeHandle(ref, () => element.current!);
  const last = useRef<{ width: number; height: number; label: string; busy: boolean }>(undefined);
  const label = typeof props.children === "string" ? props.children : "";
  const busy = !!loading;

  function measure(node: HTMLElement) {
    return { width: node.offsetWidth, height: node.offsetHeight };
  }
  useLayoutEffect(() => {
    const node = element.current;
    if (!node || blockMode === "aria") return;
    const previous = last.current;
    if (busy && previous) {
      if (previous.width && previous.height) {
        node.style.setProperty("--action-width", previous.width + "px");
        node.style.setProperty("--action-height", previous.height + "px");
      }
      previous.busy = true;
      return;
    }
    const { width, height } = measure(node);
    last.current = { width, height, label, busy };
    if (!previous || !width || !previous.width || !label || !previous.label ||
        label === previous.label || !node.animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timing = { duration: 240, easing: "ease-out" };
    const resize = node.animate([{ width: previous.width + "px" }, { width: width + "px" }], timing);
    node.setAttribute("data-changing-label", "");
    resize.onfinish = () => node.removeAttribute("data-changing-label");
    const text = node.querySelector<HTMLElement>(":scope > span:not(.ant-btn-icon, .ant-wave)");
    const enter = text?.animate([{ opacity: 0 }, { opacity: 1 }], timing);
    const old = !previous.busy && text ? document.createElement("span") : null;
    if (old) {
      old.textContent = previous.label;
      old.setAttribute("aria-hidden", "true");
      old.className = "action-previous-label";
      if (props.icon) old.style.marginInlineStart = "calc(1em + var(--control-gap))";
      node.append(old);
      old.animate([{ opacity: 1 }, { opacity: 0 }], timing).onfinish = () => old.remove();
    }
    return () => {
      if (resize.playState === "running" && last.current) last.current.width = node.offsetWidth;
      resize.cancel();
      node.removeAttribute("data-changing-label");
      enter?.cancel();
      old?.remove();
    };
  }, [label, busy, !!disabledReason, blockMode]);

  if (blockMode === "aria") {
    const describedBy = [props["aria-describedby"], disabledReason ? reasonId : undefined].filter(Boolean).join(" ") || undefined;
    return (
      <>
        <Tooltip title={disabledReason ?? null} trigger={["hover", "focus", "click"]}>
          <Button
            {...props}
            ref={element}
            className={[props.className, disabledReason ? "action-button-blocked" : undefined].filter(Boolean).join(" ")}
            disabled={!disabledReason && disabled}
            loading={loading}
            aria-disabled={disabledReason ? true : props["aria-disabled"]}
            aria-describedby={describedBy}
            data-action-button=""
            onClick={(event) => {
              if (disabledReason) {
                event.preventDefault();
                event.stopPropagation();
                return;
              }
              onTrigger?.(event.currentTarget);
              props.onClick?.(event);
            }}
          />
        </Tooltip>
        {disabledReason ? <span hidden id={reasonId}>{disabledReason}</span> : null}
      </>
    );
  }

  const button = <Button {...props} ref={element} disabled={blocked} loading={loading}
    data-action-button="" data-action-icon={props.icon ? "" : undefined}
    aria-busy={busy || undefined}
    onClickCapture={(event) => {
      if (!busy && last.current) Object.assign(last.current, measure(event.currentTarget));
      props.onClickCapture?.(event);
    }}
    onClick={(event) => {
      onTrigger?.(event.currentTarget);
      props.onClick?.(event);
    }}
    aria-describedby={disabledReason ? reasonId : props["aria-describedby"]} />;
  return disabledReason ? <Tooltip title={disabledReason} trigger={["hover", "focus"]}>
    <span className="action-button-hint" tabIndex={0} aria-describedby={reasonId}>
      {button}<span className="sr-only" id={reasonId}>{disabledReason}</span>
    </span>
  </Tooltip> : button;
}

type StandardActionProps = Omit<ActionButtonProps, "children"> & { label?: string };
export function RefreshButton({ label, icon, ...props }: StandardActionProps) {
  const defaults = useUiDefaults();
  const text = label ?? defaults.labels?.refresh ?? "刷新";
  return <ActionButton {...props} aria-label={props["aria-label"] ?? text} icon={icon ?? defaults.icons?.refresh ?? <RefreshCw size={16} aria-hidden="true" />}>{text}</ActionButton>;
}
export function RetryButton({ label, icon, ...props }: StandardActionProps) {
  const defaults = useUiDefaults();
  const text = label ?? defaults.labels?.retry ?? "重试";
  return <ActionButton {...props} aria-label={props["aria-label"] ?? text} icon={icon ?? defaults.icons?.refresh ?? <RefreshCw size={16} aria-hidden="true" />}>{text}</ActionButton>;
}
