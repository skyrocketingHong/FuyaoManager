import type { HTMLAttributes, ReactNode } from "react";
import { Tag } from "antd";
import "../styles/status.css";

export type StatusTone = "success" | "warning" | "danger" | "info" | "neutral";
export type StatusKind = StatusTone;

const tones: Record<string, StatusTone> = {
  "": "success", success: "success", good: "success",
  amber: "warning", warning: "warning",
  red: "danger", error: "danger", danger: "danger",
  blue: "info", processing: "info", info: "info",
  gray: "neutral", default: "neutral", neutral: "neutral",
};

export function StatusTag({ children, tone = "", kind, className = "", ...props }: {
  children: ReactNode; tone?: string; kind?: StatusTone;
} & HTMLAttributes<HTMLSpanElement>) {
  const status = kind ?? (Object.hasOwn(tones, tone) ? tones[tone] : "neutral");
  return <Tag {...props} variant="outlined" disabled={false} className={`status-tag status-tag--${status} ${className}`.trim()} data-tone={status}>
    {children}
  </Tag>;
}
