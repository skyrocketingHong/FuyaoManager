import { NumericReadout } from "./NumericReadout";

export type ContentStatisticItem = { key: string; label: string; value?: number | null };

export function ContentStatistics({ items }: { items: readonly ContentStatisticItem[] }) {
  return (
    <dl className="fact-grid">
      {items.map((item) => (
        <NumericReadout key={item.key} label={item.label} value={item.value} />
      ))}
    </dl>
  );
}
