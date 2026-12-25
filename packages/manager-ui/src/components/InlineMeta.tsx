import type { ReactNode } from "react";
import { presentNodes } from "./present";
import "../styles/inline-meta.css";

export type InlineMetaProps = {
  /** Peer metadata values, such as a resolution and a frame rate. Empty values take no slot. */
  items: ReadonlyArray<ReactNode>;
  /**
   * line draws a thin rule between values and clips the rule at the start of a wrapped line.
   * space keeps gaps only; use it when a value holds a link, button or other focusable control.
   */
  separator?: "line" | "space";
  className?: string;
};

/**
 * One row of peer metadata. Separators are drawn in CSS, so no separator character is read
 * aloud; copied text keeps plain spaces between values. The line variant takes a full row.
 */
export function InlineMeta({ items, separator = "line", className }: InlineMetaProps) {
  const shown = presentNodes(items);
  if (!shown.length) return null;
  const nodes: ReactNode[] = [];
  for (const [position, [item, index]] of shown.entries()) {
    if (position) nodes.push(" ");
    nodes.push(<span className="inline-meta-item" key={index}>{item}</span>);
  }
  const classes = ["inline-meta", separator === "space" && "inline-meta--space", className].filter(Boolean).join(" ");
  return separator === "space" ? <span className={classes}>{nodes}</span>
    : <span className={classes}><span className="inline-meta-items">{nodes}</span></span>;
}
