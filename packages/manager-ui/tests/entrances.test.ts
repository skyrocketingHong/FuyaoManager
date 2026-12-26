import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test, vi } from "vitest";
import { observeEntrances } from "../src/motion/entrances";
import assert from "node:assert/strict";
import { curve, defaults, kinds, motion, parseMotion, serializeMotion, spring, stagger } from "../src/motion/motionTokens";
import { anchor, clickOrigin, surfaceMotion } from "../src/motion/surfaceMotion";

test("十类参数往返、调速和异常主题输入", () => {
  assert.equal(kinds.length, 10);
  for (const kind of kinds) {
    const preset = defaults(kind);
    assert.deepEqual(parseMotion(kind, serializeMotion(preset)), preset);
    for (const raw of ["", "120 4 0 .8 NaN 1", "180 0 10 .1 1 1", "360 0 0 .9 1 9", "url(x)"])
      assert.deepEqual(parseMotion(kind, raw), preset);
  }
  const style = { getPropertyValue: (name: string) => name === "--motion-rate" ? "0.25" : "120 20 30 .9 0 2" } as CSSStyleDeclaration;
  const short = motion("list", style);
  assert.equal(short.speed, 8);
  assert.equal(short.offset, 4);
  assert.equal(short.scale, .98);
  assert.equal(stagger(1000, defaults("list")), 210);
  assert.equal(stagger(1, defaults("list")), 30);
});

test("弹簧在临界阻尼两侧可采样，预览窗口的尺寸回弹不超过约 3%", () => {
  for (const damping of [16, 26, 30, 38, 2 * Math.sqrt(600), 50]) {
    const points = spring(600, damping, 540);
    assert.ok(points.every(Number.isFinite));
    assert.equal(points[0], 0);
    assert.equal(points.at(-1), 1);
  }
  const preview = defaults("preview");
  const peak = Math.max(...curve("preview", preview).values!);
  assert.ok((1 - preview.scale) * (peak - 1) < .031 && peak > 1.1);
  assert.equal(Math.max(...curve("panel", defaults("panel")).values!), 1.0542);
  const y = defaults("menu").bounce;
  const t = y / (3 * y - 2);
  const overshoot = 3 * y * t * (1 - t) ** 2 + 3 * t ** 2 * (1 - t) + t ** 3 - 1;
  assert.equal((overshoot * 100).toFixed(1), "6.6");
});

test("浮层上下左右翻转，预览原点落在窗口内", () => {
  assert.deepEqual(anchor("bottomRight", 6), { shift: "0px -6px", origin: "100% 0%", horizontal: false });
  assert.deepEqual(anchor("topLeft", 6), { shift: "0px 6px", origin: "0% 100%", horizontal: false });
  assert.deepEqual(anchor("left", 8), { shift: "8px 0px", origin: "100% 50%", horizontal: true });
  assert.deepEqual(anchor("right", 8), { shift: "-8px 0px", origin: "0% 50%", horizontal: true });
  const box = { left: 300, top: 100, width: 480, height: 240 };
  assert.equal(clickOrigin({ x: 380, y: 155 }, box), "80px 55px");
  assert.equal(clickOrigin({ x: 5, y: 450 }, box), "0px 240px");
});

test("下拉列表首开和重开按原尺寸定位，展开动效跟随最终方向", () => {
  const surfaces = surfaceMotion(window.matchMedia("(prefers-reduced-motion: reduce)"));
  const popup = document.createElement("div");
  document.body.append(popup);
  const value = (name: string) => popup.style.getPropertyValue("--" + name);
  try {
    for (const action of ["appear", "enter"]) {
      const motionClass = "ant-slide-up-" + action;
      for (const step of ["prepare", "start"]) {
        popup.className = `ant-select-dropdown ant-select-dropdown-placement-bottomLeft ${motionClass}-${step}`;
        surfaces.update(popup);
        assert.equal(value("from-alpha"), "0");
        assert.equal(value("from-scale"), "1");
        assert.equal(value("from-shift"), "0px 0px");
      }
      // jsdom 不解析样式表中的 var(--from-alpha)，手动提供暂停时的透明度。
      popup.style.opacity = value("from-alpha");
      popup.className = `ant-select-dropdown ant-select-dropdown-placement-topLeft ${motionClass}-active`;
      surfaces.update(popup);
      assert.equal(popup.dataset.motionPhase, "in");
      assert.equal(value("surface-origin"), "0% 100%");
      assert.equal(value("from-shift"), anchor("topLeft", defaults("menu").offset).shift);
      assert.equal(value("from-scale"), value("closed-scale"));
      popup.style.opacity = "";
      popup.className = "ant-select-dropdown ant-select-dropdown-hidden";
      surfaces.update(popup);
    }
  } finally {
    surfaces.dispose();
    popup.remove();
  }
});

test("Masonry 子树退出通用列表进退场与位置过渡，避免缩放污染测高和定位", () => {
  const source = readFileSync(resolve(process.cwd(), "src/motion/entrances.ts"), "utf8");
  const css = readFileSync(resolve(process.cwd(), "src/motion/entrance.css"), "utf8");
  const selector = (name: string) => {
    const match = source.match(new RegExp(`const ${name} = "([^"]+)";`));
    assert.ok(match, `缺少 ${name} 选择器声明`);
    return match[1].split(",");
  };
  assert.ok(selector("excluded").includes(".ant-masonry"), "excluded 须包含 .ant-masonry 以跳过整棵子树");
  assert.ok(!selector("groups").includes(".ant-masonry"), "groups 不得再把 .ant-masonry 当作通用列表组");
  assert.ok(!selector("item").includes(".ant-masonry-item"), "item 不得再把 .ant-masonry-item 当作通用列表项");
  assert.match(source, /el\.closest\(excluded\)/);
  assert.match(source, /parent\.closest\(excluded\)/);
  assert.doesNotMatch(css, /--motion-list-time/);
  assert.doesNotMatch(css, /\.ant-masonry-item[^{}]*\{[^}]*\b(?:left|top|right)\s*:/);
  assert.doesNotMatch(source, /set\("list-time"/);
});

test("列表按批读取动效参数，每行仍保留原来的错峰入场", async () => {
  const list = document.createElement("ul");
  document.body.append(list);
  const stop = observeEntrances();
  try {
    await Promise.resolve();
    const read = vi.spyOn(globalThis, "getComputedStyle");
    const rows = Array.from({ length: 12 }, () => document.createElement("li"));
    const animations = rows.map(row => vi.spyOn(row, "animate"));
    list.append(...rows);
    await Promise.resolve();
    assert.equal(read.mock.calls.filter(([element]) => element === document.documentElement).length, 1);
    for (const [index, animate] of animations.entries()) {
      assert.equal(animate.mock.calls.length, 2);
      assert.equal((animate.mock.calls[0][1] as KeyframeAnimationOptions).delay, stagger(index, defaults("list")));
    }
  } finally {
    stop?.();
    list.remove();
    vi.restoreAllMocks();
  }
});
