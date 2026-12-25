import type { ButtonProps } from "antd";
import { useState, type ReactNode } from "react";
import { VersionText } from "./VersionText";
import { VersionPopover } from "./VersionPopover";

export function VersionBadge({
  version,
  label,
  details,
  onOpenChange,
  size = "small",
  popoverLabel,
  tableTitle = "构建详情",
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
  return (
    <VersionPopover
      open={open}
      size={size}
      tableTitle={tableTitle}
      label={popoverLabel ?? `版本 ${version} 详情`}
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
