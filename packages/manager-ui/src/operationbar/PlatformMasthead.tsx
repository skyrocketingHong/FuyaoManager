import { useLayoutEffect, useRef, type ReactNode } from "react";
import "./platformMasthead.css";

const track = "M1 27H88L100 15H256L269 28H343L351 20H378L395 37H420";

function Wing() {
  return <svg className="platform-masthead-wing" viewBox="0 0 420 40" preserveAspectRatio="none"
    fill="none" stroke="currentColor" aria-hidden="true" focusable="false">
    <path className="masthead-rule" d="M0 20H414" />
    <g className="masthead-circuit">
      <path d={track} opacity=".62" />
      <path opacity=".32" d="M0 11H280L286 17H331L339 9H388L405 26H420M54 34H147L154 27H236" />
      <path d="M116 20H237" strokeDasharray="1 5" strokeWidth="4" opacity=".6" />
      <path d="M268 33H343M383 17L403 37" strokeWidth="2" opacity=".72" />
      <path d="M296 21l5 5m1-5 5 5m1-5 5 5m1-5 5 5" strokeWidth="2.5" />
      <path d="M350 23h23l9 9h-16l-4-4h-17z" stroke="none" fill="currentColor" opacity=".4" />
      <path d="M244 15l4-4 4 4-4 4zM85 27l3-3 3 3-3 3z" stroke="none" fill="currentColor" />
      <path className="masthead-signal" d={track} pathLength="100" strokeWidth="2" strokeDasharray="6 .8 .6 92.6" />
      <path className="masthead-return" d="M0 11H280L286 17H331L339 9H388L405 26H420"
        pathLength="100" strokeDasharray=".6 1 3 95.4" />
    </g>
  </svg>;
}

// Match visible ink, including fallback CJK fonts. Only measure when the type or text changes.
function AlignedText({ text, edge }: { text: string; edge: "top" | "bottom" | "both" }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const node = ref.current!;
    if (typeof CanvasRenderingContext2D === "undefined") return;
    const context = document.createElement("canvas").getContext("2d");
    if (!context) return;
    const measure = () => {
      const style = getComputedStyle(node);
      context.font = style.fontWeight + " 100px " + style.fontFamily;
      const { actualBoundingBoxAscent: top, actualBoundingBoxDescent: bottom,
        fontBoundingBoxAscent: ascent, fontBoundingBoxDescent: descent } = context.measureText(text);
      const ink = top + bottom;
      if (!ink || !Number.isFinite(ascent + descent)) return;
      const offset = (top - bottom - ascent + descent) / 2;
      // Line box and ink centers differ. Anchor the two captions at opposite edges.
      if (edge === "both") node.style.setProperty("--ink-scale", String(Math.min(1.3, 100 / ink)));
      const baseline = edge === "both" ? offset : edge === "top" ? offset + ink / 2 : offset - ink / 2;
      node.style.setProperty("--ink-offset", baseline / 100 + "em");
    };
    measure();
    document.fonts?.addEventListener("loadingdone", measure);
    return () => document.fonts?.removeEventListener("loadingdone", measure);
  }, [text, edge]);
  return <span ref={ref} data-ink={edge}>{text}</span>;
}

/** Without side content, preserve the standalone display and login title layout. */
export function PlatformMasthead({ title, variant = "standard", start, caption, end }: {
  title: string;
  variant?: "standard" | "display";
  start?: ReactNode;
  caption?: readonly [string, string];
  end?: ReactNode;
}) {
  const aligned = start != null || end != null || !!caption;
  const center = <>
    <Wing />
    <span className="platform-masthead-title" title={title}>
      {aligned ? <AlignedText text={title} edge="both" /> : title}
    </span>
    <Wing />
  </>;
  return <div className="platform-masthead" data-variant={variant}>
    <div className="platform-masthead-content" data-aligned={aligned || undefined}>
      {aligned ? <>
        <div className="masthead-start">
          {start}
          {caption && <div className="masthead-caption">
            <AlignedText text={caption[0]} edge="top" />
            <AlignedText text={caption[1]} edge="bottom" />
          </div>}
        </div>
        <div className="masthead-center">{center}</div>
        <div className="masthead-end">{end}</div>
      </> : center}
    </div>
  </div>;
}
