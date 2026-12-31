import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { localizedDigits, numberCells, numberDuration, numberTransition, type Cell, type NumberEffect, type NumberFrame } from "./numberMotion";
import { useReducedMotion } from "./useReducedMotion";
import { digitStrip, observeReading } from "./digitStrip";
import "./animated-number.css";

export type { NumberEffect } from "./numberMotion";
export type AnimatedNumberProps = {
  value: number;
  effect?: NumberEffect;
  locale?: string;
  format?: Intl.NumberFormat | Intl.NumberFormatOptions;
  /** Decorative icon. Set popIcon only for locally initiated reactions. */
  icon?: ReactNode;
  popIcon?: boolean;
  /** Mirror the count-up on a bar or ring. Receives the final value even when motion is disabled. */
  onValueFrame?: (value: number) => void;
  "aria-live"?: "polite" | "off";
  className?: string;
  style?: CSSProperties;
};

const still = '[data-ui-effects="static"],[data-ui-reduced-motion],[data-number-static],[data-glass-still]';

type Tick = (time: number) => void;
const active = new Set<Tick>();
let request = 0;
function draw(time: number) {
  request = 0;
  active.forEach(tick => tick(time));
  if (active.size && !request) request = requestAnimationFrame(draw);
}
function schedule(tick: Tick) {
  active.add(tick);
  if (!request) request = requestAnimationFrame(draw);
  return () => {
    active.delete(tick);
    if (!active.size && request) {
      cancelAnimationFrame(request);
      request = 0;
    }
  };
}

function Face({ cell, digits, effect }: { cell: Cell; digits: string[]; effect: NumberEffect }) {
  const { text, position, layers, flap } = cell;
  if (effect === "flip" && cell.digit !== undefined) {
    return <span className="mn-card">
      <span className="mn-half mn-top" style={{ filter: flap ? `brightness(${1 - .27 * (1 + flap.upperAngle / 90)})` : undefined }}>{text}</span>
      <span className="mn-half mn-bottom" style={{ filter: flap ? `brightness(${1 - .225 * (1 - flap.lowerAngle / 90)})` : undefined }}>
        {flap?.bottom ?? text}
      </span>
      {flap && <>
        <span className="mn-half mn-top mn-leaf" style={{
          transform: `perspective(300px) rotateX(${flap.upperAngle}deg)`, filter: `brightness(${1 + .45 * flap.upperAngle / 90})`,
        }}>{flap.top}</span>
        {flap.closing && <span className="mn-half mn-bottom mn-leaf" style={{
          transform: `perspective(300px) rotateX(${flap.closing.angle}deg)`,
          filter: `brightness(${1 - .45 * flap.closing.angle / 90})`,
        }}>{flap.closing.text}</span>}
        <span className="mn-half mn-bottom mn-leaf" style={{
          transform: `perspective(300px) rotateX(${flap.lowerAngle}deg)`, filter: `brightness(${1 - .45 * flap.lowerAngle / 90})`,
        }}>{text}</span>
      </>}
    </span>;
  }
  if (position !== undefined) {
    const nearest = Math.round(position);
    return <span className="mn-roll">
      {[nearest - 1, nearest, nearest + 1].map(n =>
        <span key={n} style={{ transform: `translateY(${(n - position) * 100}%)` }}>{digits[(n % 10 + 10) % 10]}</span>)}
    </span>;
  }
  if (layers) return layers.map(l => <span className="mn-layer" key={l.text} style={{
    opacity: l.alpha, filter: `blur(${l.blur}px)`, transform: `translateY(${l.y}%) scale(${l.scale})`,
  }}>{l.text}</span>);
  return text;
}

function measure(frame: NumberFrame, row: HTMLElement): NumberFrame {
  return { ...frame, cells: frame.cells.map((cell, i) => ({
    ...cell, width: cell.width ?? row.children[i].getBoundingClientRect().width,
  })) };
}

export function AnimatedNumber(props: AnimatedNumberProps) {
  const { format, locale, effect = "odometer", icon, className, style, value } = props;
  const formatter = useMemo(() => format instanceof Intl.NumberFormat ? format :
    new Intl.NumberFormat(locale, format), [locale, format]);
  if (effect === "none") {
    return <span className={["manager-number", className].filter(Boolean).join(" ")} style={style}>
      {icon && <span className="mn-icon" aria-hidden="true">{icon}</span>}
      <span aria-live={props["aria-live"] ?? "off"} aria-atomic="true">{formatter.format(value)}</span>
    </span>;
  }
  if ((effect === "flip" || effect === "odometer") && typeof HTMLElement !== "undefined" &&
      typeof HTMLElement.prototype.animate === "function" && typeof document.timeline?.currentTime === "number" && !props.popIcon) {
    return <NativeNumber key={effect} {...props} effect={effect} formatter={formatter} />;
  }
  return <MovingNumber {...props} effect={effect} formatter={formatter} />;
}

function NativeNumber({ value, formatter, effect, icon, className, style, "aria-live": live = "polite" }:
  AnimatedNumberProps & { effect: "flip" | "odometer"; formatter: Intl.NumberFormat }) {
  const row = useRef<HTMLSpanElement>(null);
  const visible = useRef(typeof IntersectionObserver !== "function");
  const strip = useRef<ReturnType<typeof digitStrip>>(undefined);
  const digits = useMemo(() => localizedDigits(formatter), [formatter]);
  const reduced = useReducedMotion();
  const duration = numberDuration(effect, className);
  useLayoutEffect(() => {
    const node = row.current!;
    const model = strip.current = digitStrip(node, effect === "flip", duration);
    const release = observeReading(node, on => { visible.current = on; if (!on) model.settle(); });
    const pause = () => { if (document.hidden) model.settle(); };
    document.addEventListener("visibilitychange", pause);
    return () => { release(); model.destroy(); document.removeEventListener("visibilitychange", pause); };
  }, [effect, duration]);
  useLayoutEffect(() => {
    const scope = row.current?.closest("[data-ui-skin]");
    const enabled = !reduced && !document.hidden && visible.current && !window.matchMedia?.("(forced-colors: active)").matches &&
      !scope?.matches(still);
    strip.current?.update(numberCells(value, formatter, digits, effect), value, digits, enabled);
  }, [value, formatter, digits, effect, duration, reduced]);
  return <span className={["manager-number", className].filter(Boolean).join(" ")} style={style} data-effect={effect}>
    {icon && <span className="mn-icon" aria-hidden="true">{icon}</span>}
    <span className="mn-value"><span className="mn-plain" aria-live={live} aria-atomic="true">{formatter.format(value)}</span>
      <span className="mn-row mn-native" aria-hidden="true" ref={row} /></span>
  </span>;
}

function MovingNumber({ value, effect, formatter, icon, popIcon = false, onValueFrame,
  "aria-live": live = "polite", className, style }: AnimatedNumberProps & {
    effect: NumberEffect; formatter: Intl.NumberFormat;
  }) {
  const text = formatter.format(value);
  const digits = useMemo(() => effect === "odometer" || effect === "flip" ? localizedDigits(formatter) : [], [formatter, effect]);
  const target = useMemo(() => ({
    value, cells: numberCells(value, formatter, digits, effect),
  }), [value, formatter, digits, effect]);
  const [{ frame, goal }, present] = useState<{ frame: NumberFrame; goal: string }>({ frame: target, goal: text });
  const root = useRef<HTMLSpanElement>(null);
  const row = useRef<HTMLSpanElement>(null);
  const probe = useRef<HTMLSpanElement>(null);
  const visible = useRef(true);
  const stop = useRef<() => void>(undefined);
  const notify = useRef(onValueFrame);
  const previous = useRef<NumberEffect>(undefined);
  const reduced = useReducedMotion();
  const duration = numberDuration(effect, className);

  useLayoutEffect(() => { notify.current = onValueFrame; });
  useLayoutEffect(() => {
    const hide = () => { if (document.hidden) stop.current?.(); };
    const release = observeReading(root.current!, on => { visible.current = on; if (!on) stop.current?.(); });
    document.addEventListener("visibilitychange", hide);
    return () => {
      release();
      document.removeEventListener("visibilitychange", hide);
      stop.current = undefined;
      previous.current = undefined;
    };
  }, []);

  // Inline options and callbacks can change identity on every render without changing the result.
  useLayoutEffect(() => {
    const node = root.current!;
    const prior = previous.current;
    previous.current = effect;
    const count = effect === "count-up";
    const first = !prior && count && value !== 0;
    const changed = prior === effect && goal !== text;
    const forced = window.matchMedia?.("(forced-colors: active)");
    const blocked = () => reduced || document.hidden || !visible.current || forced?.matches ||
      node.closest("[data-ui-skin]")?.matches(still);
    const finish = () => {
      if (frame !== target || stop.current) present({ frame: target, goal: text });
      stop.current = undefined;
      if (count) notify.current?.(value);
    };
    if ((!first && !changed) || !Number.isFinite(value) ||
      !Number.isFinite(frame.value) || blocked() || typeof requestAnimationFrame !== "function") {
      finish();
      return;
    }

    const end = measure(target, probe.current ?? row.current!);
    const start = first ? { value: 0, cells: [{ ...end.cells[0], text: formatter.format(0) }] } : measure(frame, row.current!);
    const at = numberTransition(start, end, effect, formatter, popIcon && !!icon, duration);
    const began = performance.now();
    const tick = (time: number) => {
      const next = at(Math.max(0, time - began));
      if (next === end || blocked()) {
        stop.current?.();
        return;
      }
      present({ frame: next, goal: text });
      if (count) notify.current?.(next.value);
    };
    const cancel = schedule(tick);
    stop.current = () => { cancel(); finish(); };
    tick(began);
    return cancel;
  }, [text, value, effect, duration, reduced]);

  const cells = (items: Cell[], scale?: number) => items.map(cell =>
    <span className="mn-cell" key={cell.key} style={{
      width: cell.width, opacity: cell.alpha,
      transform: cell.key === "number" && scale ? `scale(${1 + .7 * (scale - 1)})` : undefined,
    }}><Face cell={cell} digits={digits} effect={effect} /></span>);
  return <span ref={root} className={["manager-number", className].filter(Boolean).join(" ")} style={style} data-effect={effect}>
    {icon && <span className="mn-icon" aria-hidden="true">
      <span style={{ transform: popIcon && frame.scale ? `scale(${frame.scale})` : undefined }}>{icon}</span>
      {frame.ring !== undefined && <span className="mn-outline" style={{
        opacity: 1 - frame.ring ** 2, transform: `scale(${1 + 1.1 * frame.ring})`,
      }}>{icon}</span>}
    </span>}
    <span className="mn-value">
      <span className="mn-plain" aria-live={live} aria-atomic="true">{text}</span>
      <span className="mn-row" ref={row} aria-hidden="true">{cells(frame.cells, frame.scale)}</span>
      {goal !== text && <span className="mn-row mn-probe" ref={probe} aria-hidden="true">{cells(target.cells)}</span>}
    </span>
  </span>;
}
