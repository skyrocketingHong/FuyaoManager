import type { ButtonProps } from "antd";
import { useState, type ReactNode } from "react";
import { VersionText } from "./VersionText";
import { useUiDefaults } from "./hostDefaults";
import { VersionPopover } from "./VersionPopover";

export function VersionBadge({
  version,
  label,
  details,
  onOpenChange,
  size = "small",
  popoverLabel: popoverLabelProp,
  tableTitle: tableTitleProp,
}: {
  version: string;
  label?: string;
  details: ReactNode;
  onOpenChange?: (open: boolean) => void;
  size?: ButtonProps["size"];
  popoverLabel?: string;
  tableTitle?: string;
}) {
  const [open, setOpen] = useState(false);
  const defaults = useUiDefaults();
  const tableTitle = tableTitleProp ?? defaults.labels?.buildDetails ?? "构建详情";
  const popoverLabel = popoverLabelProp ?? defaults.labels?.versionDetails?.(version) ?? `版本 ${version} 详情`;
  return (
    <VersionPopover
      open={open}
      size={size}
      tableTitle={tableTitle}
      label={popoverLabel}
      content={details}
      onOpenChange={(next) => {
        setOpen(next);
        onOpenChange?.(next);
      }}
    >
      {label && <span className="version-badge-label">{label}</span>}
      <VersionText>{version}</VersionText>
    </VersionPopover>
  );
}
