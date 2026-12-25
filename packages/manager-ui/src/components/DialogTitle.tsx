import type { ReactNode } from "react";
import { present } from "./present";
import "../styles/dialog-title.css";
import { useUiDefaults } from "./hostDefaults";

export type DialogTitleProps = {
  /** Action or topic first, such as "编辑 CI 源" or "模块配置". */
  title: ReactNode;
  /** Name or identity of the target object. */
  subject?: ReactNode;
  /** Sets the subject in the monospace face when it is a file name, ID or version. */
  mono?: boolean;
  /** Moves a long subject to its own second line. */
  stacked?: boolean;
  /** Emit an explicit whitespace text node between title and subject (for accessible-name joins). */
  inlineSpace?: boolean;
};

/** Shared title of a dialog, drawer or detail page: action or topic first, target object after it. */
export function DialogTitle({ title, subject, mono, stacked, inlineSpace }: DialogTitleProps) {
  const defaults = useUiDefaults();
  const resolvedInlineSpace = inlineSpace ?? defaults.inlineDialogTitleSpace ?? false;
  return <span className={["dialog-title", stacked && "dialog-title--stacked"].filter(Boolean).join(" ")}>
    <span className="dialog-title-title">{title}</span>
    {present(subject) && resolvedInlineSpace ? " " : null}
    {present(subject) && <span className={mono ? "dialog-title-subject version-text" : "dialog-title-subject"}>{subject}</span>}
  </span>;
}
