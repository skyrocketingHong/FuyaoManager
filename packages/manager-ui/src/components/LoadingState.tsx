import "../styles/loading.css";
import { Spin } from "antd";

export type LoadingStateVariant = "page" | "section" | "fill";

/** 页面、内容分区与宿主定高容器共用的等待状态。 */
export function LoadingState({ label, variant, spec, className = "" }: {
  label?: string; variant?: LoadingStateVariant; spec?: LoadingStateVariant; className?: string;
}) {
  const size = variant ?? spec ?? "page";
  return <div className={`loading-state loading-state--${size} ${className}`.trim()}
    role="status" aria-live="polite" aria-busy="true">
    <Spin size={size === "page" ? "large" : "medium"} aria-hidden="true" />
    <span className="loading-state-label">{label ?? (size === "section" ? "正在加载" : "正在加载页面")}</span>
  </div>;
}

export function CardLoading({ label = "正在加载卡片" }: { label?: string }) {
  return <LoadingState variant="fill" label={label} />;
}
