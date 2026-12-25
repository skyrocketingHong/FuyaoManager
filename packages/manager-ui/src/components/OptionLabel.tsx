import type { ReactNode } from "react";
import { present } from "./present";
import "../styles/option-label.css";

export type OptionLabelProps = {
  /** Main name of the selected value. */
  primary: ReactNode;
  /** Secondary identity or scope, shown in the secondary text color. */
  secondary?: ReactNode;
  /** Status tag after the text, such as "暂不可用". */
  status?: ReactNode;
};

/**
 * Closed Select: the secondary identity gives way before the name and status.
 */
export function OptionLabel({ primary, secondary, status }: OptionLabelProps) {
  return <span className="option-label">
    <span>{primary}</span>
    {present(secondary) && " "}
    {present(secondary) && <span className="option-label-secondary">{secondary}</span>}
    {present(status) && " "}
    {present(status) && <span className="option-label-status">{status}</span>}
  </span>;
}
