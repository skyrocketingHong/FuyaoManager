import { test } from "vitest";
import assert from "node:assert/strict";
import { observeOverflowText, readingScrollGeometry, selectMenuWidth } from "../src/components/textOverflow";

test("reading scroll starts only for real overflow and retains a seamless copy gap", () => {
  assert.equal(readingScrollGeometry(140, 140), null);
  assert.equal(readingScrollGeometry(140.5, 140), null);
  assert.equal(readingScrollGeometry(140, 0), null);
  assert.equal(readingScrollGeometry(Number.NaN, 100), null);
  assert.equal(readingScrollGeometry(20, 400), null);
  const geometry = readingScrollGeometry(180, 100)!;
  assert.equal(geometry.distance, 204);
  assert.equal(geometry.duration, (204 / 18) * 1000);
});

test("下拉菜单放得下时与按钮同宽，否则取最长与最短文字宽度的平均值并保留内边距", () => {
  const longest = 240 + 32;
  const average = (240 + 40) / 2 + 32;
  assert.equal(selectMenuWidth(720, longest, average), 720);
  assert.equal(selectMenuWidth(longest, longest, average), longest);
  assert.equal(selectMenuWidth(210, longest, average), 172);
  assert.equal(selectMenuWidth(80, longest, average), 172);
});

test("unmount releases shared observers, the pending measurement and all external listeners", () => {
  const originals = new Map<string, PropertyDescriptor | undefined>();
  const observers: { disconnected: boolean }[] = [];
  const listeners = new Set<string>();
  let cancelled = 0;
  class ElementStub {
    nodeType = 1;
    closest() {
      return null;
    }
  }
  class ObserverStub {
    disconnected = false;
    constructor() {
      observers.push(this);
    }
    observe() {}
    unobserve() {}
    disconnect() {
      this.disconnected = true;
    }
  }
  const events = (scope: string) => ({
    addEventListener: (name: string) => listeners.add(`${scope}:${name}`),
    removeEventListener: (name: string) => listeners.delete(`${scope}:${name}`),
  });
  const replacements = {
    HTMLElement: ElementStub,
    Element: ElementStub,
    Node: { TEXT_NODE: 3 },
    NodeFilter: { SHOW_TEXT: 4 },
    MutationObserver: ObserverStub,
    ResizeObserver: ObserverStub,
    IntersectionObserver: ObserverStub,
    requestAnimationFrame: () => 7,
    cancelAnimationFrame: (id: number) => {
      cancelled = id;
    },
    window: { ...events("window"), matchMedia: () => ({ matches: false, ...events("media") }) },
    document: {
      ...events("document"),
      documentElement: {},
      fonts: events("fonts"),
      createTreeWalker: () => ({ nextNode: () => false }),
    },
  };
  try {
    for (const [key, value] of Object.entries(replacements)) {
      originals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
      Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
    }
    const release = observeOverflowText(new ElementStub() as unknown as HTMLElement);
    assert.equal(observers.length, 4);
    assert.ok(listeners.size > 0);
    release();
    assert.equal(cancelled, 7);
    assert.equal(listeners.size, 0);
    assert.ok(observers.every((observer) => observer.disconnected));
  } finally {
    for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
