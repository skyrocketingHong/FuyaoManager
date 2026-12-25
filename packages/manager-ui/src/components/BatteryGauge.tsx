import { batteryReading } from "./batteryReading";

export function BatteryGauge({ value, label = "电量", slot, charging = false }: {
  value: number | null | undefined;
  label?: string;
  slot?: string;
  charging?: boolean;
}) {
  const { percent, text, level } = batteryReading(value);
  const description = `${label}：${percent === null ? "未采集" : text}${charging ? "，充电中" : ""}`;
  return <span className="battery-gauge" data-battery-slot={slot} data-level={level}
    data-charging={charging ? "" : undefined}
    data-unavailable={percent === null ? "" : undefined} role="img" aria-label={description} title={description}>
    <span className="battery-gauge-track" aria-hidden="true">
      {percent !== null && <span className="battery-gauge-fill" style={{ width: `${percent}%` }} />}
    </span>
    <span className="battery-gauge-value" aria-hidden="true">{text}</span>
  </span>;
}
