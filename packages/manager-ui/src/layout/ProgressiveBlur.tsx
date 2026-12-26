import type { Ref } from "react";
import "../styles/progressive-blur.css";
import "../styles/sidebar-edges.css";

export function ProgressiveBlur({ edge, className, ref }: {
  edge: "top" | "bottom";
  className?: string;
  ref?: Ref<HTMLSpanElement>;
}) {
  return <span ref={ref} className={`progressive-blur ${className ?? ""}`.trim()} data-edge={edge} aria-hidden="true" />;
}
