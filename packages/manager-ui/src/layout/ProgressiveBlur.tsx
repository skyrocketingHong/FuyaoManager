import "../styles/progressive-blur.css";

export function ProgressiveBlur({ edge, className }: { edge: "top" | "bottom"; className?: string }) {
  return <span className={`progressive-blur ${className ?? ""}`.trim()} data-edge={edge} aria-hidden="true">
    <span /><span /><span /><span /><span />
  </span>;
}
