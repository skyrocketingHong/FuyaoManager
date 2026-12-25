export type DeviceConnectionState = "online" | "offline" | "unknown";
export type DeviceConnectionSource = {
  connectionState?: DeviceConnectionState;
  health?: {
    evidence?: "observation" | "link" | "none";
    host?: { reachable?: boolean };
    driver?: { processState?: string };
    hardware?: { state?: DeviceConnectionState; stale?: boolean };
  };
};

/** 连接展示与证据状态分开；缺少证据不显示在线，也不改变执行结果或控制占用。 */
export function deviceConnection(device?: DeviceConnectionSource | null, fresh = true) {
  const health = device?.health, hardware = health?.hardware;
  const hostOffline = health?.host?.reachable === false && health.evidence !== "link";
  const faulted = fresh && !hostOffline && health?.driver?.processState === "failed";
  let state: DeviceConnectionState = "unknown";
  if (fresh && !hostOffline && !faulted && health?.evidence !== "none" && !hardware?.stale) {
    const reported = device?.connectionState ?? hardware?.state;
    if ((reported === "online" || reported === "offline") && (!hardware || hardware.state === reported)) state = reported;
  }
  const displayState = faulted ? "fault" : state === "online" ? "online" : "offline";
  const text = displayState === "fault" ? "故障" : displayState === "online" ? "在线" : "离线";
  const title = !fresh ? "状态读取已过期，当前按离线显示。" : hostOffline ? "管理连接离线，当前没有有效的硬件连接报告。" :
    faulted ? "驱动进程已报告故障，请查看主机运行记录。" : state === "online" ? "有效健康报告显示设备在线。" :
      state === "offline" ? "设备端已确认硬件断开。" : "当前未取得有效的硬件连接报告，按离线显示。";
  return { state, displayState, text, tone: displayState === "fault" ? "red" : state === "online" ? "" : "gray",
    online: state === "online", title } as const;
}
