import { useRef, useState, type ReactNode } from "react";
import { Button, Dropdown } from "antd";
import type { useReorder } from "../motion/useReorder";
import "../styles/reorder.css";
import { useUiDefaults } from "./hostDefaults";

type Reorder = ReturnType<typeof useReorder>;

export interface ReorderLabels {
  moveToPosition?: (position: number) => string;
  handle?: (args: { name: string; position: number; total: number }) => string;
  instructions?: string;
}

const defaultLabels: Required<ReorderLabels> = {
  moveToPosition: (position) => `移至第 ${position} 项`,
  handle: ({ name, position, total }) => `调整 ${name} 的顺序，当前第 ${position} 项，共 ${total} 项`,
  instructions: "点击或按向下方向键选择位置。按空格或回车拿起，用方向键移动，再按空格或回车放下。按 Esc 取消。",
};

function DefaultGripIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">
      <circle cx="9" cy="5" r="1.6" /><circle cx="15" cy="5" r="1.6" />
      <circle cx="9" cy="12" r="1.6" /><circle cx="15" cy="12" r="1.6" />
      <circle cx="9" cy="19" r="1.6" /><circle cx="15" cy="19" r="1.6" />
    </svg>
  );
}

export function ReorderHandle({ reorder, name, index, total, labels, icon }: {
  reorder: Reorder;
  name: string;
  index: number;
  total: number;
  labels?: ReorderLabels;
  icon?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const handle = useRef<HTMLButtonElement>(null);
  const defaults = useUiDefaults();
  const text: Required<ReorderLabels> = { ...defaultLabels, ...defaults.labels?.reorder, ...labels };
  return (
    <Dropdown
      trigger={["click"]}
      placement="bottomRight"
      autoFocus
      open={open}
      styles={{ menu: { maxBlockSize: "min(60vh, 20rem)", overflowY: "auto" } }}
      onOpenChange={(next) => {
        if (!next || reorder.canOpenMenu()) setOpen(next);
      }}
      menu={open ? {
        items: Array.from({ length: total }, (_, position) => ({
          key: position,
          label: text.moveToPosition(position + 1),
          disabled: index === position
        })),
        onClick: ({ key, domEvent }) => {
          if (handle.current) reorder.moveTo(handle.current, Number(key), name, domEvent.nativeEvent);
        }
      } : undefined}
    >
      <Button
        ref={handle}
        size="small"
        type="text"
        className="reorder-handle"
        icon={icon ?? defaults.icons?.grip ?? <DefaultGripIcon />}
        aria-label={text.handle({ name, position: index + 1, total })}
        aria-haspopup="menu"
        aria-expanded={open}
        {...reorder.handleProps(name, () => setOpen(true))}
      />
    </Dropdown>
  );
}

export function ReorderFeedback({ reorder, instructions }: { reorder: Reorder; instructions?: string }) {
  const defaults = useUiDefaults();
  return (
    <>
      <span id={reorder.instructionsId} className="sr-only">{instructions ?? defaults.labels?.reorder?.instructions ?? defaultLabels.instructions}</span>
      <span className="sr-only" role="status" aria-atomic="true">{reorder.announcement}</span>
    </>
  );
}
