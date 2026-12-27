import { Progress, type ProgressProps } from "antd";
import type { CSSProperties } from "react";
import "../styles/progress-bar.css";

export type ProgressBarProps = {
  type?: ProgressProps["type"];
  /** 0–100 completion percentage. */
  percent?: number;
  "aria-label"?: string;
  strokeColor?: ProgressProps["strokeColor"];
  status?: NonNullable<ProgressProps["status"]>;
  /** Accessible name for the progress bar. */
  label?: string;
  showInfo?: boolean;
  size?: ProgressProps["size"];
  className?: string;
  style?: CSSProperties;
};

/** Unknown progress stays indeterminate, even for a requested dial. */
export function ProgressBar({ type = "line", percent, status = "active", label, showInfo = false, size = "small", className, style, strokeColor, "aria-label": ariaLabel }: ProgressBarProps) {
  const name = label ?? ariaLabel;
  const clamped = typeof percent === "number" && Number.isFinite(percent) ? Math.max(0, Math.min(100, Math.round(percent))) : undefined;
  return (
    <div data-radial={clamped !== undefined && type !== "line" ? type : undefined} className={className ? `manager-progress-bar ${className}` : "manager-progress-bar"} style={style}>
      {clamped === undefined ? <progress aria-label={name} /> :
        <Progress type={type} percent={clamped} status={status} showInfo={showInfo} size={size} strokeColor={strokeColor} aria-label={name} />}
    </div>
  );
}
