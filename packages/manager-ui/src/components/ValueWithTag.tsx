import type { CSSProperties, ReactNode } from "react";

/** 同组读数共享值列宽，标签不随版本或构建号长度移动。 */
export function ValueWithTag({ value, tag, width = "12ch", title, mono = true }: {
  value: ReactNode; tag?: ReactNode; width?: string; title?: string; mono?: boolean;
}) {
  return <span className={`value-with-tag${mono ? "" : " value-with-tag--text"}`} style={{ "--value-width": width } as CSSProperties}>
    <span className={`value-with-tag-value${mono ? " version-text" : ""}`} title={title}>{value ?? "—"}</span>{tag}
  </span>;
}
