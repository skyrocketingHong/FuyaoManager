import { Button, Select } from "antd";
import type { PageHeaderItem } from "./pageHeaderSlots";
import { PageTabs } from "./PageTabs";
import { StatusTag } from "../components/StatusTag";

// 驱动页顶部插槽渲染：tabs 统一走 PageTabs（segmented-group），不用 Tabs 撑高操作栏。
export function PackageHeaderControls({ items, onAction, showLabels = false, compact = false }: {
  items: readonly PageHeaderItem[]; onAction: (id: string, value?: string) => void; showLabels?: boolean; compact?: boolean;
}) {
  const priority = { tabs: 0, select: 1, text: 2, button: 3 };
  const ordered = [...items].sort((a, b) => priority[a.kind] - priority[b.kind]);
  return <div className="package-header-controls">{ordered.map((item) => item.kind === "select" ? <Select key={item.id}
    size={compact ? "small" : undefined} aria-label={item.label} placeholder={item.label} value={item.value} options={item.options} disabled={item.disabled}
    onChange={(value) => onAction(item.id, value)} /> : item.kind === "tabs" ? <div key={item.id} className="package-header-tabs">
    {showLabels && <span aria-hidden="true">{item.label}</span>}<PageTabs ariaLabel={item.label}
      value={item.value ?? ""} options={item.options ?? []} disabled={item.disabled} onChange={(value) => onAction(item.id, value)} /></div> :
    item.kind === "button" ? <Button key={item.id} size={compact ? "small" : undefined} disabled={item.disabled}
      onClick={() => onAction(item.id, item.value)}>{item.label}</Button> : item.tone
      ? <StatusTag key={item.id} tone={item.tone}>{item.label}</StatusTag>
      : <span key={item.id} className="package-header-text" title={item.label}>{item.label}{item.value ? ` ${item.value}` : ""}</span>)}</div>;
}
