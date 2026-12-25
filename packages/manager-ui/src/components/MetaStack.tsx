import type { ReactNode } from "react";
import { present } from "./present";
import "../styles/meta-stack.css";

export type MetaStackProps = {
  /** First line: the status or action, which may hold tags. */
  primary: ReactNode;
  /** Second line: an explanation, consequence or time. Not rendered when empty. */
  secondary?: ReactNode;
  secondaryTone?: "muted" | "warning" | "danger";
  className?: string;
};

/** A primary line with an optional secondary line, for details too long to sit beside the main text. */
export function MetaStack({ primary, secondary, secondaryTone = "muted", className }: MetaStackProps) {
  const hasPrimary = present(primary), hasSecondary = present(secondary);
  if (!hasPrimary && !hasSecondary) return null;
  return <span className={["meta-stack", className].filter(Boolean).join(" ")}
    data-secondary-tone={hasSecondary ? secondaryTone : undefined}>
    {hasPrimary && <span className="meta-stack-primary">{primary}</span>}
    {hasSecondary && <span className="meta-stack-secondary">{secondary}</span>}
  </span>;
}
