import { Alert, Empty } from "antd";
import type { CSSProperties, ReactNode } from "react";

type SurfaceStateKind = "empty" | "error" | "warning" | "info" | "success";

export function SurfaceState({ kind, title, description, action, className, style }: {
  kind: SurfaceStateKind;
  title?: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
  style?: CSSProperties;
}) {
  if (kind === "empty") return <Empty className={className} style={style} image={Empty.PRESENTED_IMAGE_SIMPLE}
    description={description ?? title ?? "暂无数据"} styles={{ description: { color: "var(--muted-foreground)" } }}>
    {action}
  </Empty>;

  const tone = kind === "error" ? "danger" : kind;
  const color = `var(--status-${tone})`;
  return <Alert className={className} style={style} type={kind} showIcon title={title ?? description}
    description={title ? description : undefined} action={action} styles={{
      root: { backgroundColor: `color-mix(in srgb, ${color} 6%, var(--card))`, borderColor: `color-mix(in srgb, ${color} 34%, var(--card))` },
      icon: { color },
    }} />;
}
