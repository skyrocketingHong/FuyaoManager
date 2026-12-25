import { Progress, type ProgressProps } from "antd";
import type { CSSProperties } from "react";
import "../styles/progress-bar.css";

export type ProgressBarProps = {
  /** 0–100 completion percentage. */
  percent: number;
  status?: NonNullable<ProgressProps["status"]>;
  /** Accessible name for the progress bar. */
  label?: string;
  showInfo?: boolean;
  size?: ProgressProps["size"];
  className?: string;
  style?: CSSProperties;
};

/** Linear progress bar matching the robot-platform update progress track style. */
export function ProgressBar({ percent, status = "active", label, showInfo = false, size = "small", className, style }: ProgressBarProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  return (
    <div className={className ? `manager-progress-bar ${className}` : "manager-progress-bar"} style={style}>
      <Progress percent={clamped} status={status} showInfo={showInfo} size={size} aria-label={label} />
    </div>
  );
}
