import { useLayoutEffect, useRef, useState } from "react";
import { TableText } from "./TableText";
import "../styles/numeric-readout.css";

export type NumericReadoutProps = {
  label: string;
  value: string | number | null | undefined;
  unit?: string;
  valueChars?: number;
};

const compact = new Intl.NumberFormat("zh-CN", { notation: "compact", maximumSignificantDigits: 4 });
const groups = new WeakMap<Element, Map<HTMLElement, (level: number) => void>>();
let observer: ResizeObserver | undefined;
let context: CanvasRenderingContext2D | null;

function fitGroup(parent: Element) {
  const group = groups.get(parent);
  if (!group?.size) return;
  context ??= document.createElement("canvas").getContext("2d");
  if (!context) return;
  let level = 0;
  for (const node of group.keys()) {
    if (!node.clientWidth) continue;
    const style = getComputedStyle(node);
    context.font = style.font || [style.fontWeight, style.fontSize, style.fontFamily].join(" ");
    const gap = node.dataset.unit ? parseFloat(style.columnGap) || 0 : 0;
    const width = context.measureText(node.dataset.value! + node.dataset.unit!).width;
    if (width + gap > node.clientWidth) level = Math.max(level, width * .85 + gap > node.clientWidth ? 2 : 1);
  }
  group.forEach(update => update(level));
}

/** Keep readings in the same definition list comparable. Never reinterpret formatted device values. */
export function NumericReadout({ label, value, unit, valueChars }: NumericReadoutProps) {
  const ref = useRef<HTMLElement>(null);
  const previous = useRef(value);
  useLayoutEffect(() => {
    const node = ref.current;
    const changed = !Object.is(previous.current, value);
    previous.current = value;
    if (!changed || value == null || !node?.animate ||
        !node.closest("[data-ui-skin]")?.matches("[data-ui-effects]:not([data-ui-reduced-motion],[data-tech-idle])") ||
        !window.matchMedia?.("(prefers-reduced-motion: no-preference) and (forced-colors: none)").matches) return;
    const pulse = node.animate([{ backgroundColor: "var(--reading-flash, transparent)" }, { backgroundColor: "transparent" }], 300);
    return () => pulse.cancel();
  }, [value]);
  const [level, setLevel] = useState(0);
  const exact = String(value ?? "—");
  useLayoutEffect(() => {
    const node = ref.current;
    const parent = node?.closest("dl") ?? node?.parentElement;
    if (!node || !parent) return;
    observer ??= new ResizeObserver(entries => {
      const changed = new Set(entries.map(({ target }) => target.closest("dl") ?? target.parentElement));
      for (const group of changed) if (group) fitGroup(group);
    });
    const group = groups.get(parent) ?? new Map<HTMLElement, (level: number) => void>();
    groups.set(parent, group);
    group.set(node, setLevel);
    observer.observe(node);
    return () => {
      observer?.unobserve(node);
      group.delete(node);
      if (!group.size) groups.delete(parent);
      else queueMicrotask(() => fitGroup(parent));
    };
  }, [exact, unit]);
  const candidate = level === 2 && typeof value === "number" && Number.isFinite(value) ? compact.format(value) : exact;
  const shown = candidate.length < exact.length ? candidate : exact;
  return <div className="numeric-readout" data-density={level || undefined}>
    <dt className="numeric-readout-label">{label}</dt>
    <dd ref={ref} className="numeric-readout-measurement" data-value={exact} data-unit={unit ?? ""}
      aria-label={shown !== exact ? [exact, unit].filter(Boolean).join(" ") : undefined}>
      <span className="numeric-readout-value" style={level === 2 ? { flexBasis: "auto" } : valueChars === undefined ? undefined : { flexBasis: `${valueChars}ch` }}>
        {shown === exact ? exact : <TableText full={exact}>{shown}</TableText>}
      </span>
      {unit && <>{" "}<span className="numeric-readout-unit">{unit}</span></>}
    </dd>
  </div>;
}
