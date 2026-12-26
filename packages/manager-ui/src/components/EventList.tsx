import type { Key, ReactNode } from "react";
import "../styles/overlay-panel.css";

export type EventListItem = {
  key: Key;
  at: string;
  time: ReactNode;
  message: ReactNode;
  warning?: boolean;
};

/** Compact chronological entries. The caller owns filtering, localization and order. */
export function EventList({ title, actions, items, empty }: {
  title: string; actions?: ReactNode; items: readonly EventListItem[]; empty: ReactNode;
}) {
  return <section className="ui-events" aria-label={title}>
    <header className="ui-overlay-heading"><strong>{title}</strong>{actions}</header>
    {items.length ? <ol>{items.map(item =>
      <li key={item.key} data-warning={item.warning || undefined}>
        <time dateTime={item.at}>{item.time}</time>{item.message}
      </li>)}</ol> : <span>{empty}</span>}
  </section>;
}
