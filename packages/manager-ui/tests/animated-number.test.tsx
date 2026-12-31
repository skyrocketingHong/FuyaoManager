import { StrictMode } from "react";
import { act, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AnimatedNumber } from "../src/entries/motion";
import { localizedDigits, numberCells, numberTransition, type NumberEffect } from "../src/motion/numberMotion";

function clock() {
  vi.useFakeTimers({ toFake: ["performance", "requestAnimationFrame", "cancelAnimationFrame"] });
  return (ms: number) => act(() => vi.advanceTimersByTime(ms));
}
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const en = new Intl.NumberFormat("en-US");
function snapshot(value: number, effect: NumberEffect, format = en) {
  return { value, cells: numberCells(value, format, localizedDigits(format), effect).map(c => ({ ...c, width: 10 })) };
}

it("keeps localized places and affixes stable through carries, decimals and grouping", () => {
  const format = new Intl.NumberFormat("ar-EG", { style: "currency", currency: "EGP" });
  const small = snapshot(999.99, "odometer", format);
  const big = snapshot(1000.01, "odometer", format);
  const rise = numberTransition(small, big, "odometer", format, false);
  const drop = numberTransition(big, small, "odometer", format, false);
  const at = (frame: ReturnType<typeof rise>, place: number) => frame.cells.find(c => c.place === place)!;
  expect(at(rise(20), -2).position).toBeGreaterThan(9);
  expect(at(rise(20), -1).position).toBe(9);
  expect(at(drop(20), -2).position).toBeLessThan(1);
  for (const frame of [rise(200), drop(200)]) {
    expect(at(frame, 3).width).toBeGreaterThan(0);
    expect(at(frame, 3).width).toBeLessThan(10);
    expect(frame.cells.find(c => c.key.startsWith("group"))?.width).toBeCloseTo(at(frame, 3).width!);
    expect(frame.cells.filter(c => c.place === undefined).every(c => c.position === undefined)).toBe(true);
  }
  expect(rise(1200).cells.map(c => c.text).join("")).toBe(format.format(1000.01));
  expect(drop(1200)).toBe(small);
  const middle = rise(210);
  const reverse = numberTransition(middle, small, "odometer", format, false);
  expect(at(reverse(0), -2).position).toBeCloseTo(at(middle, -2).position!);
});

it("shares a clock and retargets count-up from the visible value, even under StrictMode", () => {
  const advance = clock();
  const report = vi.fn();
  const group = (value: number) => <StrictMode>
    <AnimatedNumber value={value} effect="count-up" locale="en-US" onValueFrame={report} />
    <AnimatedNumber value={value} effect="count-up" format={{ style: "percent" }} />
  </StrictMode>;
  const view = render(group(100));
  const read = () => view.container.querySelector(".mn-row")!.textContent!;
  expect(read()).toBe("0");
  expect(vi.getTimerCount()).toBe(1);
  advance(128);
  const middle = read();
  expect(Number(middle)).toBeGreaterThan(0);
  expect(Number(middle)).toBeLessThan(100);
  view.rerender(group(4));
  expect(read()).toBe(middle);
  advance(1248);
  expect(read()).toBe("4");
  expect(report).toHaveBeenLastCalledWith(4);
  expect(vi.getTimerCount()).toBe(0);
});

it.each(["slide", "blur-morph"] as const)("keeps overlapping %s layers through rapid reversals", effect => {
  const advance = clock();
  const format = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 0 });
  const element = (value: number) => <AnimatedNumber value={value} format={format} effect={effect} />;
  const view = render(element(999));
  const layers = () => [...view.container.querySelectorAll<HTMLElement>(".mn-layer")];
  expect(layers()).toHaveLength(0);
  view.rerender(element(1000));
  advance(208);
  const initial = layers().filter(node => Number(node.style.opacity) > 0);
  expect(initial.length).toBeGreaterThan(1);
  if (effect === "slide") expect(initial[0].style.transform).toContain("translateY(-");
  else expect(initial[0].style.filter).toContain("blur(");
  const alphas = initial.map(n => Number(n.style.opacity)).sort();
  view.rerender(element(999));
  expect(layers().map(n => Number(n.style.opacity)).sort()).toEqual(alphas);
  advance(480);
  expect(layers()).toHaveLength(0);
  expect(view.container.querySelector(".mn-row")?.textContent).toBe("999");
});

it("turns only changed cards and keeps only the latest number in the live region", () => {
  const advance = clock();
  const face = (value: number) => <AnimatedNumber value={value} effect="flip" format={{ minimumIntegerDigits: 2 }} />;
  const view = render(face(10));
  const query = (selector: string) => view.container.querySelectorAll(selector);
  expect(query(".mn-leaf")).toHaveLength(0);
  view.rerender(face(9));
  expect(query(".mn-leaf")).toHaveLength(4);
  expect(query('[aria-live="polite"]')).toHaveLength(1);
  expect(query("[aria-live]")[0].textContent).toBe("09");
  advance(576);
  view.rerender(face(8));
  expect(query(".mn-leaf")).toHaveLength(2);
  advance(400);
  expect(query(".mn-card")).toHaveLength(2);
  expect(query(".mn-top.mn-leaf")[0].textContent).toBe("9");
  expect(query(".mn-bottom.mn-leaf")[0].textContent).toBe("8");
  view.unmount();
  expect(vi.getTimerCount()).toBe(0);
});

it.each(["frame", "native"])("shortens only clock flips and settles static %s readings", renderer => {
  const advance = clock();
  const animate = vi.spyOn(Element.prototype, "animate");
  const timeline = Object.getOwnPropertyDescriptor(document, "timeline");
  Object.defineProperty(document, "timeline", {
    configurable: true, value: renderer === "native" ? { currentTime: 0 } : undefined,
  });
  try {
    const face = (value: number, effects = "standard") => <div data-ui-skin="navy-tech" data-ui-effects={effects}>
      <AnimatedNumber value={value} effect="flip" className="seconds manager-clock" aria-live="off" />
      <AnimatedNumber value={value} effect="flip" />
    </div>;
    const view = render(face(1));
    view.rerender(face(2));
    if (renderer === "native") {
      expect(animate.mock.calls.map(([, timing]) => timing)).toMatchObject([
        { duration: 160 }, { duration: 160, delay: 160 },
        { duration: 280 }, { duration: 280, delay: 280 },
      ]);
    } else {
      advance(304);
      expect(view.container.querySelectorAll(".mn-leaf")).toHaveLength(4);
      advance(16);
      expect(view.container.querySelector(".manager-clock .mn-leaf")).toBeNull();
      expect(view.container.querySelectorAll(".mn-leaf")).toHaveLength(2);
    }
    animate.mockClear();
    view.rerender(face(3, "static"));
    expect(animate).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
    expect(view.container.querySelector(".mn-leaf:not([hidden])")).toBeNull();
    expect(view.container.querySelector(".manager-clock .mn-top")?.textContent).toBe("3");
  } finally {
    if (timeline) Object.defineProperty(document, "timeline", timeline);
    else Reflect.deleteProperty(document, "timeline");
  }
});

it("limits icon feedback to local pops and settles immediately on hide", () => {
  const advance = clock();
  const face = (value: number, local = false) =>
    <AnimatedNumber value={value} effect="pop" icon={<svg />} popIcon={local} />;
  const view = render(face(1));
  view.rerender(face(2));
  advance(128);
  expect(view.container.querySelector(".mn-outline")).toBeNull();
  view.rerender(face(3, true));
  advance(128);
  expect(view.container.querySelector(".mn-outline")).toBeTruthy();
  const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
  act(() => { document.dispatchEvent(new Event("visibilitychange")); });
  expect(view.container.querySelector(".mn-outline")).toBeNull();
  view.rerender(face(4, true));
  hidden.mockReturnValue(false);
  act(() => { document.dispatchEvent(new Event("visibilitychange")); });
  expect(view.container.querySelector(".mn-row")?.textContent).toBe("4");
  expect(vi.getTimerCount()).toBe(0);
});

it("skips offscreen changes and honors the nearest reduced motion setting", () => {
  clock();
  let target: Element;
  let visible: (entries: Partial<IntersectionObserverEntry>[]) => void;
  vi.stubGlobal("IntersectionObserver", class {
    constructor(callback: typeof visible) { visible = callback; }
    observe(node: Element) { target = node; }
    unobserve() {}
    disconnect() {}
  });
  const face = (value: number, reduced = false) => <div data-ui-skin="standard" data-ui-reduced-motion={reduced ? "" : undefined}>
    <AnimatedNumber value={value} />
  </div>;
  const view = render(face(1));
  act(() => visible([{ target, isIntersecting: false }]));
  view.rerender(face(2));
  act(() => visible([{ target, isIntersecting: true }]));
  expect(vi.getTimerCount()).toBe(0);
  view.rerender(face(3, true));
  expect(vi.getTimerCount()).toBe(0);
  view.rerender(face(4));
  expect(vi.getTimerCount()).toBe(1);
  act(() => visible([{ target, isIntersecting: false }]));
  expect(vi.getTimerCount()).toBe(0);
  expect(view.container.querySelector(".mn-row")?.textContent).toBe("4");
});

it("uses one plain text node for frequent updates and no animation for reduced motion", () => {
  clock();
  const format = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
  const view = render(<AnimatedNumber value={1200} format={format} effect="none" />);
  expect(view.container.textContent).toBe(format.format(1200));
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("prefers-reduced-motion"), addEventListener() {}, removeEventListener() {},
  }));
  view.rerender(<AnimatedNumber value={1200} format={format} effect="count-up" />);
  view.rerender(<AnimatedNumber value={-99.01} format={format} effect="count-up" />);
  expect(view.container.querySelector(".mn-row")?.textContent).toBe(format.format(-99.01));
  expect(vi.getTimerCount()).toBe(0);
});

it("keeps card surfaces covered when another flip starts after the hinge", () => {
  const advance = clock();
  const face = (value: number) => <AnimatedNumber value={value} effect="flip" />;
  const view = render(face(3));
  view.rerender(face(2));
  advance(352);
  const lower = () => view.container.querySelector<HTMLElement>(".mn-bottom.mn-leaf")!;
  const transform = lower().style.transform;
  view.rerender(face(1));
  expect(lower().textContent).toBe("2");
  expect(lower().style.transform).toBe(transform);
  advance(576);
  expect(view.container.querySelector(".mn-bottom")?.textContent).toBe("1");
});
