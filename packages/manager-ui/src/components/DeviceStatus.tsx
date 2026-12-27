import { Tooltip } from "antd";
import { deviceConnection, type DeviceState } from "../core/domain/deviceState";
import { Tag } from "./Widgets";

type DeviceStatusProps = { device?: Partial<DeviceState> | null; fresh?: boolean; focusable?: boolean };

export function DeviceStatusTags({ device, fresh = true, focusable = true }: DeviceStatusProps) {
  if (device?.driverState === "unconfigured")
    return <span className="device-status-tags"><Tag tone="warning">未知设备</Tag></span>;
  const connection = deviceConnection(device, fresh);
  return (
    <span className="device-status-tags">
      <Tooltip title={connection.title} trigger={focusable ? ["hover", "focus"] : ["hover", "click"]}>
        <span tabIndex={focusable ? 0 : undefined}><Tag tone={connection.tone}>{connection.text}</Tag></span>
      </Tooltip>
    </span>
  );
}
