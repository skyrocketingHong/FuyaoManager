import type { ReactNode } from "react";
import { Space } from "antd";
import type { DeviceState } from "../core/domain/deviceState";
import { Panel, type CardVariant } from "./Panel";
import { DeviceStatusTags } from "./DeviceStatus";
import { FeedbackNotice } from "./FeedbackNotice";
import { CardLoading } from "./LoadingState";
import { SurfaceState } from "./SurfaceState";

export function DeviceCapabilityPanel({ title, device, fresh = true, variant = "info", tags,
  loading = false, error, empty, actions, headerActions, version, children, className }: {
  title?: string;
  device?: Partial<DeviceState> | null;
  fresh?: boolean;
  variant?: CardVariant;
  tags?: ReactNode;
  loading?: boolean;
  error?: string;
  empty?: string;
  actions?: ReactNode;
  headerActions?: ReactNode;
  version?: string;
  children?: ReactNode;
  className?: string;
}) {
  return <Panel title={title} variant={variant} className={className} actions={headerActions} version={version} tags={device || tags ? <>
    {device && <DeviceStatusTags device={device} fresh={fresh} />}{tags}
  </> : undefined}>
    {actions}
    {loading ? <CardLoading skeleton={variant === "media" || variant === "map" ? "media" : variant === "table" ? "table" : "form"} />
      : error ? <SurfaceState kind="warning" title={error} />
      : empty ? <SurfaceState kind="empty" title={empty} />
      : children}
  </Panel>;
}

// 只组合现有参数与操作，不接管各设备的输入校验或 Enter、停止语义。
export function DeviceParameterForm({ label, busy = false, className, children, actions }: {
  label: string;
  busy?: boolean;
  className?: string;
  children: ReactNode;
  actions?: ReactNode;
}) {
  return className ? <div className={className} role="group" aria-label={label} aria-busy={busy}>
    {children}{actions}
  </div> : <Space wrap role="group" aria-label={label} aria-busy={busy}>{children}{actions}</Space>;
}

export function DeviceOperationResult({ pending, error, unknown = false, message, children }: {
  pending?: string;
  error?: string;
  unknown?: boolean;
  message?: string;
  children?: ReactNode;
}) {
  const text = unknown ? "操作结果未知，请核对设备状态" : error || pending || message;
  return <>
    <FeedbackNotice id="device-operation" level={unknown ? "warning" : error ? "error" : pending ? "info" : "success"}
      message={text} persistent={unknown || !!pending} />
    {unknown && <SurfaceState kind="warning" title="操作结果未知，请核对设备状态" />}
    {children}
  </>;
}
