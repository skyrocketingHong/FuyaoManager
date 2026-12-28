import "../styles/control-groups.css";
import type { ReactNode } from "react";
import { VersionText } from "./VersionText";

const machineField = /版本|构建|提交|摘要|编号|实例|协议|架构|主机名称|地址|镜像|路径|分支|ID\b/;

export function DeviceFacts({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="device-facts ui-facts">
      {items.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{machineField.test(label) && (typeof value === "string" || typeof value === "number")
            ? <VersionText>{value}</VersionText> : value ?? "未采集"}</dd>
        </div>
      ))}
    </dl>
  );
}
