import type { HTMLAttributes } from "react";

export function VersionText({ className = "", children, ...props }: HTMLAttributes<HTMLElement>) {
  return <span {...props} className={`version-text ${className}`.trim()}>{children ?? "—"}</span>;
}
