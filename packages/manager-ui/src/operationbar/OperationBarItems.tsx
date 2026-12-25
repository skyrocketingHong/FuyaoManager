import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Button, Checkbox, Dropdown, Input, Select, Tooltip } from "antd";
import { ArrowLeft, ChevronDown, Download, MoreHorizontal, Plus, RefreshCw, Search, Upload } from "lucide-react";
import { ActionButton, RefreshButton, RetryButton } from "../components/ActionButton";
import { StatusTag, type StatusTone } from "../components/StatusTag";
import type { PageHeaderItem } from "./pageHeaderSlots";
import { PackageHeaderControls } from "./PackageHeaderControls";
import { PageTabs, type PageTabOption } from "./PageTabs";

type Option = { value: string | number; label: string; title?: string; disabled?: boolean };
type Base = { key: string };
type MenuItem = Base & {
  kind: "menu"; label: string; disabled?: boolean;
  items: { key: string; label: string; disabled?: boolean; danger?: boolean; onClick: () => void }[];
};
export type OperationBarItem = Base & (
  | { kind: "text"; text: string; tone?: StatusTone; mono?: boolean; reserve?: string }
  | { kind: "search"; label: string; value: string; onChange: (value: string) => void; placeholder?: string; maxLength?: number; allowClear?: boolean; disabled?: boolean; icon?: boolean }
  | { kind: "select"; label: string; value?: string | number; options: Option[]; onChange: (value: string | number | undefined) => void; placeholder?: string; allowClear?: boolean; disabled?: boolean; searchable?: boolean; emptyText?: string; presentation?: "capsule" }
  | { kind: "multi-select"; label: string; value: string[]; options: Option[]; onChange: (value: string[]) => void; placeholder?: string; disabled?: boolean }
  | { kind: "checkbox"; label: string; checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean; indeterminate?: boolean }
  | { kind: "tabs"; label: string; value: string; options: PageTabOption[]; onChange: (value: string) => void; disabled?: boolean }
  | { kind: "button"; label: string; reserveOnly?: boolean; keepVisible?: boolean; ariaLabel?: string; onClick: () => void; disabled?: boolean; disabledReason?: string; loading?: boolean; danger?: boolean; primary?: boolean; link?: boolean; icon?: "back" | "add" | "refresh" | "retry" | "download" | "upload" | "more"; iconOnly?: boolean; expanded?: boolean; pressed?: boolean }
  | MenuItem
  | { kind: "driver"; items: PageHeaderItem[]; onAction: (id: string, value?: string) => void }
  | { kind: "custom"; node: ReactNode }
);
const icons = { back: ArrowLeft, add: Plus, refresh: RefreshCw, retry: RefreshCw, download: Download, upload: Upload, more: MoreHorizontal };

function OperationBarMenu({ item }: { item: MenuItem }) {
  const trigger = useRef<HTMLButtonElement | HTMLAnchorElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const disabled = item.disabled || item.items.length === 0;
  useEffect(() => { if (disabled) setOpen(false); }, [disabled]);
  const showing = open && !disabled;
  useEffect(() => {
    if (!showing) return;
    const frame = requestAnimationFrame(() => popup.current?.querySelector<HTMLElement>("[role=menu]")?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, [showing]);
  const closeAndFocusTrigger = () => {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  };
  return <Dropdown trigger={["click"]} placement="bottomLeft" destroyOnHidden
    disabled={disabled} open={showing} onOpenChange={setOpen}
    popupRender={(menu) => <div ref={popup}>{menu}</div>}
    styles={{ root: { maxInlineSize: "calc(100dvw - 32px)" }, itemContent: { whiteSpace: "normal", overflowWrap: "anywhere" } }}
    menu={{
      "aria-label": item.label,
      items: item.items.map(({ key, label, disabled, danger }) => ({ key, label, disabled, danger })),
      onKeyDown: (event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        closeAndFocusTrigger();
      },
      onClick: ({ key, domEvent }) => {
        const command = item.items.find((entry) => entry.key === key);
        if (!showing || !command || command.disabled) return;
        // Enter is handled by the menu. Its default action must not click the restored trigger.
        if (domEvent.type === "keydown") {
          domEvent.preventDefault();
          domEvent.stopPropagation();
        }
        closeAndFocusTrigger();
        command.onClick();
      },
    }}>
    <Button ref={trigger} disabled={disabled} aria-haspopup="menu" aria-expanded={showing}
      icon={<ChevronDown size={14} aria-hidden="true" />} iconPlacement="end"
      onKeyDown={(event) => {
        if (event.key === "ArrowDown" && !showing) {
          event.preventDefault();
          setOpen(true);
        }
      }}>{item.label}</Button>
  </Dropdown>;
}

export function OperationBarItems({ items, adaptive }: { items: readonly OperationBarItem[]; adaptive?: boolean }) {
  if (adaptive) return <AdaptiveActions items={items} />;
  return <>{items.map((item) => {
    if (item.kind === "custom") return <div className="operation-custom" key={item.key}>{item.node}</div>;
    if (item.kind === "driver") return <PackageHeaderControls key={item.key} items={item.items} onAction={item.onAction} />;
    if (item.kind === "menu") return <OperationBarMenu key={item.key} item={item} />;
    if (item.kind === "text") {
      const text = item.reserve ? <span className="operation-readout">
        <span aria-hidden="true">{item.reserve}</span><span>{item.text}</span>
      </span> : item.text;
      return item.tone ? <StatusTag key={item.key} kind={item.tone}>{text}</StatusTag> :
        <span key={item.key} className={item.mono ? "version-text" : undefined}>{text}</span>;
    }
    if (item.kind === "tabs") return <PageTabs key={item.key} ariaLabel={item.label} value={item.value} options={item.options} onChange={item.onChange} disabled={item.disabled} />;
    if (item.kind === "checkbox") return <Checkbox key={item.key} checked={item.checked} disabled={item.disabled}
      indeterminate={item.indeterminate} onChange={(event) => item.onChange(event.target.checked)}>{item.label}</Checkbox>;
    if (item.kind === "multi-select") return <Select<string[]> key={item.key} className="operation-multi-select" mode="multiple" maxTagCount="responsive" aria-label={item.label}
      value={item.value} options={item.options} onChange={item.onChange} placeholder={item.placeholder} disabled={item.disabled} />;
    if (item.kind === "search") return <OperationSearch key={item.key} item={item} />;
    if (item.kind === "select") return <Select<string | number> key={item.key} aria-label={item.label} placeholder={item.placeholder}
      value={item.value} options={item.options} allowClear={item.allowClear} disabled={item.disabled}
      showSearch={item.searchable ? { optionFilterProp: ["label", "title"] } : undefined} notFoundContent={item.emptyText} onChange={item.onChange} />;
    const reserved = item.reserveOnly ? { disabled: true, style: { visibility: "hidden" as const } } : undefined;
    if ((item.icon === "refresh" || item.icon === "retry") && !item.iconOnly) {
      const StandardButton = item.icon === "refresh" ? RefreshButton : RetryButton;
      return <StandardButton key={item.key} label={item.label} aria-label={item.ariaLabel} type={item.primary ? "primary" : "default"}
        danger={item.danger} disabled={item.disabled} disabledReason={item.disabledReason} loading={item.loading} onClick={item.onClick} {...reserved} />;
    }
    const Icon = item.icon ? icons[item.icon] : undefined;
    return <ActionButton key={item.key} type={item.iconOnly ? "text" : item.link ? "link" : item.primary ? "primary" : "default"} danger={item.danger} disabled={item.disabled}
      disabledReason={item.disabledReason} loading={item.loading} icon={Icon ? <Icon size={15} aria-hidden="true" /> : undefined}
      aria-label={item.ariaLabel ?? (item.iconOnly ? item.label : undefined)} aria-expanded={item.expanded} aria-pressed={item.pressed} onClick={item.onClick} {...reserved}>{item.iconOnly ? undefined : item.label}</ActionButton>;
  })}</>;
}

function OperationSearch({ item }: { item: Extract<OperationBarItem, { kind: "search" }> }) {
  const [short, setShort] = useState(false);
  const field = useRef<import("antd").InputRef>(null);
  const text = item.placeholder ?? item.label;
  useLayoutEffect(() => {
    const input = field.current?.input;
    if (!input) return;
    const context = document.createElement("canvas").getContext("2d");
    if (!context) return;
    const measure = () => {
      const style = getComputedStyle(input);
      context.font = style.font;
      setShort(context.measureText(text).width > input.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight));
    };
    const resize = new ResizeObserver(measure);
    resize.observe(input);
    document.fonts?.addEventListener("loadingdone", measure);
    return () => {
      resize.disconnect();
      document.fonts?.removeEventListener("loadingdone", measure);
    };
  }, [text, item.icon, item.allowClear]);
  return <Tooltip title={short && !item.value ? text : null} placement="topLeft" trigger={["hover", "focus"]} mouseEnterDelay={0.38}>
    <Input ref={field} className="operation-search" aria-label={item.label}
      placeholder={short ? "搜索" : text} value={item.value} maxLength={item.maxLength} allowClear={item.allowClear}
      disabled={item.disabled} prefix={item.icon ? <Search size={15} aria-hidden="true" /> : undefined}
      onChange={(event) => item.onChange(event.target.value)} />
  </Tooltip>;
}

// Only the page's action slot participates. Never reparent a driver, live control,
// confirmation, receipt check or a button carrying its own expanded/pressed state.
function AdaptiveActions({ items }: { items: readonly OperationBarItem[] }) {
  const group = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState({ compact: false, hidden: [] as string[] });
  const eligible = (item: OperationBarItem) => item.kind === "button" && !item.danger && !item.primary &&
    !item.reserveOnly && !item.keepVisible && !item.disabledReason && !item.loading && item.expanded == null && item.pressed == null;

  useLayoutEffect(() => {
    const row = group.current;
    const view = row?.closest<HTMLElement>(".topbar-main,[data-scroll-row]");
    if (!row || !view) return;
    const content = view.querySelector<HTMLElement>(".topbar-items") ?? view;
    const measure = () => {
      if (!view.clientWidth) return;
      // Measure the actual controls, including the current locale and zoom. Restore the
      // rendered state before paint. A single compact icon costs less than a More menu.
      row.dataset.measure = "full";
      const gap = parseFloat(getComputedStyle(row).columnGap) || 0;
      const budget = view.clientWidth - (content === view ? 0 : content.offsetWidth - row.offsetWidth);
      const compact = row.offsetWidth > budget;
      const hidden: string[] = [];
      if (compact) {
        row.dataset.measure = "compact";
        const width = row.offsetWidth;
        if (width > budget) {
          const more = row.querySelector<HTMLElement>("[data-more]")!;
          const candidates = [...row.querySelectorAll<HTMLElement>("[data-secondary]")];
          const cost = more.offsetWidth + gap;
          let saved = 0;
          for (const item of candidates.reverse()) {
            saved += item.offsetWidth + gap;
            hidden.unshift(item.dataset.secondary!);
            if (width - saved + cost <= budget) break;
          }
          if (saved <= cost) hidden.length = 0;
        }
      }
      const focus = document.activeElement?.closest<HTMLElement>("[data-secondary],[data-more]");
      if (focus && row.contains(focus)) {
        const move = focus.dataset.secondary && hidden.includes(focus.dataset.secondary)
          ? "[data-more] button" : focus.hasAttribute("data-more") && !hidden.length ? "[data-secondary] button:enabled" : "";
        if (move) requestAnimationFrame(() => {
          if (document.activeElement === document.body || focus.contains(document.activeElement)) row.querySelector<HTMLElement>(move)?.focus();
        });
      }
      delete row.dataset.measure;
      setLayout(old => old.compact === compact && old.hidden.length === hidden.length &&
        old.hidden.every((key, i) => key === hidden[i]) ? old : { compact, hidden });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(view);
    for (const child of content.children) if (!child.contains(row) && !child.hasAttribute("data-edge-controls")) observer.observe(child);
    document.fonts?.addEventListener("loadingdone", measure);
    return () => {
      observer.disconnect();
      document.fonts?.removeEventListener("loadingdone", measure);
    };
  }, [items]);

  const folded = items.flatMap(item => item.kind === "button" && eligible(item) && layout.hidden.includes(item.key) ? [item] : []);
  return <div className="adaptive-actions" ref={group} data-compact={layout.compact || undefined}>
    {items.map(item => {
      if (item.kind !== "button" || !eligible(item)) return <OperationBarItems key={item.key} items={[item]} />;
      const Icon = item.icon && icons[item.icon];
      return <span key={item.key} data-secondary={item.key} data-folded={folded.includes(item) || undefined}>
        {Icon && !item.iconOnly ?
          <Tooltip trigger={["hover", "focus"]} title={layout.compact ? item.label : null}>
            <Button icon={<Icon size={15} aria-hidden="true" />} disabled={item.disabled}
              aria-label={item.ariaLabel ?? item.label} onClick={item.onClick} type={item.link ? "link" : "default"}>
              <span className="action-caption">{item.label}</span>
            </Button>
          </Tooltip> : <OperationBarItems items={[item]} />}
      </span>;
    })}
    <span data-more="" data-folded={!folded.length || undefined}>
      <OperationBarMenu item={{ key: "overflow", kind: "menu", label: "更多", items: folded }} />
    </span>
  </div>;
}
