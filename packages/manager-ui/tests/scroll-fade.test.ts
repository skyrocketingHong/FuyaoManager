import { afterEach, expect, test, vi } from "vitest";
import { thumbLength } from "../src/motion/scrollBars";
import { observeScrollFade } from "../src/motion/scrollFade";

let stop: (() => void) | undefined;
afterEach(() => {
  stop?.();
  stop = undefined;
  vi.restoreAllMocks();
  vi.useRealTimers();
  document.body.replaceChildren();
});

async function flush() {
  await Promise.resolve();
  vi.advanceTimersToNextFrame();
}

test("拖动与文字更新只测量所属滚动区域，样式变化仍能发现和释放自定义遮罩", async () => {
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame"] });
  const root = document.createElement("div");
  const card = document.createElement("section");
  const label = document.createElement("span");
  label.textContent = "1";
  card.append(label);
  card.style.position = "relative";
  root.append(card);
  document.body.append(root);
  root.style.overflowY = "auto";
  let height = 240;
  Object.defineProperties(root, {
    clientHeight: { value: 100 },
    scrollHeight: { get: () => height },
  });
  stop = observeScrollFade(root);
  await flush();
  expect(root.hasAttribute("data-scroll-fade-bottom")).toBe(true);

  const scan = vi.spyOn(card, "querySelectorAll");
  const styles = vi.spyOn(globalThis, "getComputedStyle");
  height = 100;
  card.style.translate = "12px 10px";
  card.style.scale = "1.02";
  label.firstChild!.nodeValue = "2";
  await flush();
  expect(scan).not.toHaveBeenCalled();
  expect(styles).not.toHaveBeenCalled();
  expect(root.hasAttribute("data-scroll-fade")).toBe(false);

  height = 240;
  root.style.maskImage = "linear-gradient(black, transparent)";
  card.className = "active";
  card.style.overflowY = "auto";
  Object.defineProperties(card, { clientHeight: { value: 80 }, scrollHeight: { value: 240 } });
  await flush();
  expect(scan).not.toHaveBeenCalled();
  expect(root.hasAttribute("data-scroll-fade")).toBe(false);
  expect(card.hasAttribute("data-scroll-fade-bottom")).toBe(true);
  root.style.removeProperty("mask-image");
  card.style.removeProperty("overflow-y");
  await flush();
  expect(root.hasAttribute("data-scroll-fade-bottom")).toBe(true);
  expect(card.hasAttribute("data-scroll-fade")).toBe(false);
});

test("横向滚动保留焦点与方向，移出观察范围回收按钮和键盘入口", async () => {
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame"] });
  const root = document.createElement("div");
  const row = document.createElement("div");
  row.dataset.scrollRow = "";
  row.style.overflowX = "auto";
  row.style.direction = "rtl";
  Object.defineProperties(row, { clientWidth: { value: 100 }, scrollWidth: { value: 240 } });
  root.append(row);
  document.body.append(root);
  stop = observeScrollFade(root);
  await flush();
  const [left, right] = root.querySelectorAll("button");
  expect(row.tabIndex).toBe(0);
  expect(left.hidden).toBe(false);
  expect(right.hidden).toBe(true);
  left.focus();
  row.scrollLeft = -140;
  row.dispatchEvent(new Event("scroll"));
  expect(left.hidden).toBe(true);
  expect(right.hidden).toBe(false);
  expect(document.activeElement).toBe(right);
  document.body.append(row);
  await flush();
  expect(root.querySelector("button")).toBeNull();
  expect(row.hasAttribute("tabindex")).toBe(false);
  expect(row.hasAttribute("data-scroll-inline")).toBe(false);
});

test("滑块按可见比例取长，短轨道不溢出，常规轨道保留最小拖动长度", () => {
  expect(thumbLength(200, 99, 100)).toBe(80);
  expect(thumbLength(200, 25, 100)).toBe(50);
  expect(thumbLength(200, 1, 100)).toBe(32);
  expect(thumbLength(20, 1, 100)).toBe(20);
});

test("只接管启用且溢出的区域，保留原生输入和禁用区，释放时移除浮层", async () => {
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame"] });
  vi.spyOn(window, "matchMedia").mockImplementation(query => ({
    matches: query.includes("pointer: fine"), addEventListener() {}, removeEventListener() {},
  }) as MediaQueryList);
  const root = document.createElement("section");
  document.body.append(root);
  root.style.setProperty("--ui-scrollbars", "overlay");
  const list = document.createElement("div");
  const skip = document.createElement("div");
  skip.dataset.scrollNative = "";
  const input = document.createElement("textarea");
  for (const field of [list, skip, input]) {
    field.style.setProperty("--ui-scrollbars", "overlay");
    field.style.overflowY = "auto";
    Object.defineProperties(field, { clientHeight: { value: 100 }, scrollHeight: { value: 500 } });
    root.append(field);
  }
  stop = observeScrollFade(root);
  await flush();
  expect(list.dataset.scrollArea).toBe("y");
  expect(root.querySelectorAll("[data-scroll-area]")).toHaveLength(1);
  expect(root.querySelector("[data-scroll-overlay]")?.ariaHidden).toBe("true");
  expect(root.querySelector("[data-scroll-thumb]")).not.toBeNull();
  stop();
  stop = undefined;
  expect(root.querySelector("[data-scroll-overlay], [data-scroll-area], [data-scroll-probe], [data-scroll-preview-card]")).toBeNull();
});
