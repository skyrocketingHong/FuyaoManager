export { deviceConnection } from "./deviceConnection";

export type EdgeDriverProcessState = "unknown" | "starting" | "running" | "stopped" | "failed";
export type DeviceConnectionState = "online" | "offline" | "unknown";
export type DeviceFeatures = { video: boolean; arm: boolean; acoustic: boolean };
export type DevicePageDeclaration = {
  extensionRef?: { moduleId: string; route: string };
  sectionId: string;
  title: string;
  icon?: string;
  rendererId: string;
  requiredCapabilities: string[];
  permissions: string[];
};
export type DevicePageProvider = "driver" | "legacy" | "none";
export type DeviceAccess = {
  mode: "driver" | "legacy" | "unknown";
  source?: string;
};

export type DeviceHealth = {
  evidence: "observation" | "link" | "none";
  host: { reachable: boolean };
  driver?: {
    instanceId: string;
    packageVersion: string;
    instanceGeneration: number;
    processState: EdgeDriverProcessState;
    updatedAtMs: number;
  };
  hardware: {
    state: DeviceConnectionState;
    stale: boolean;
    lastState?: DeviceConnectionState;
    observedAtUnixMs?: number;
    receivedAtMs?: number;
  };
  capabilities?: { capabilityId: string; state: "unknown" | "ready" | "unavailable"; stale: boolean }[];
  freshness?: { expiresAtMs: number; remainingMs: number; stale: boolean };
};

/** 接入归属与连接状态分别消费；兼容 online 仅在 connectionState 为 online 时为 true。 */
export type DeviceState = {
  driverState?: "configured" | "unconfigured";
  features?: DeviceFeatures;
  devicePages?: DevicePageDeclaration[];
  devicePageProvider?: DevicePageProvider;
  access: DeviceAccess;
  connectionState: DeviceConnectionState;
  health: DeviceHealth;
};

export function deviceFeatures(device?: Partial<DeviceState> | null): DeviceFeatures {
  return device?.features ?? { video: false, arm: false, acoustic: false };
}
