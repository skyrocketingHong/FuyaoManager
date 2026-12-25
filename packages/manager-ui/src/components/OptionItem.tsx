import type { ReactNode } from "react";
import { present } from "./present";
import "../styles/option-item.css";

export type OptionItemProps = {
  /** Main name. */
  primary: ReactNode;
  /** Secondary identity, such as a host ID, device ID or model. */
  secondary?: ReactNode;
  /** Sets the secondary identity in the monospace face. */
  mono?: boolean;
  /** Optional second line, such as the branch, job and date of a CI build. */
  description?: ReactNode;
  /** Status tag aligned to the end of the first line. */
  status?: ReactNode;
};

/** Content of a Select option: name, identity and status on the first line, optional details below. */
export function OptionItem({ primary, secondary, mono, description, status }: OptionItemProps) {
  return <span className="option-item">
    <span className="option-item-main">
      <span className="option-item-leading">
        <span className="option-item-primary">{primary}</span>
        {present(secondary) && <span className={mono ? "option-item-secondary version-text" : "option-item-secondary"}>{secondary}</span>}
      </span>
      {present(status) && <span className="option-item-status">{status}</span>}
    </span>
    {present(description) && <span className="option-item-description">{description}</span>}
  </span>;
}
