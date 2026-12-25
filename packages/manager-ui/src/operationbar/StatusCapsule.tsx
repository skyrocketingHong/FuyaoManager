import { Button } from "antd";
import { useId, useState, type ReactNode, type RefObject } from "react";
import { StatusTriggerEffects, type StatusCapsuleEffect } from "./StatusTriggerEffects";
import "./statusCapsule.css";

export type { StatusCapsuleEffect } from "./StatusTriggerEffects";

type StatusCapsuleProps = {
  label: string;
  actionsLabel?: string;
  icon?: ReactNode;
  trigger?: ReactNode;
  children?: ReactNode;
  actions: ReactNode;
  expanded?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
  triggerRef?: RefObject<HTMLButtonElement | null>;
  capsuleRef?: RefObject<HTMLDivElement | null>;
  effect?: StatusCapsuleEffect;
  className?: string;
};

export function StatusCapsule({ label, actionsLabel, icon, trigger, children, actions, expanded, onExpandedChange,
  triggerRef, capsuleRef, effect, className }: StatusCapsuleProps) {
  const actionsId = useId();
  const [internalExpanded, setInternalExpanded] = useState(true);
  const open = expanded ?? internalExpanded;
  const toggleLabel = `${open ? "收起" : "展开"}${label}`;

  return <div ref={capsuleRef} className={className ? `status-capsule ${className}` : "status-capsule"}
    data-expanded={open ? "" : undefined} data-capsule-effect={effect?.kind}>
    {trigger ?? <div className="status-trigger-anchor">
      <Button ref={triggerRef} type="text" className="status-trigger status-capsule-toggle"
        aria-expanded={open} aria-controls={actionsId} aria-label={toggleLabel} title={toggleLabel}
        data-capsule-icon-only={open ? undefined : ""} onClick={() => {
          if (expanded === undefined) setInternalExpanded(!open);
          onExpandedChange?.(!open);
        }}>
        <span className="status-trigger-icon" aria-hidden="true">{icon}</span>
        {children && <span className="status-trigger-details" aria-hidden="true">{children}</span>}
      </Button>
    </div>}
    <div className="status-capsule-extension" id={actionsId} inert={!open}>
      <div className="status-capsule-actions" role="group" aria-label={actionsLabel ?? label}>{actions}</div>
    </div>
    <StatusTriggerEffects effect={effect} />
  </div>;
}
