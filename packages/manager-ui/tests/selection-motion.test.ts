import { test } from "vitest";
import assert from "node:assert/strict";
import { animateSelection } from "../src/motion/selectionMotion";

function recorder(matches: string[] = []) {
  const calls: { frames: Keyframe[]; options: KeyframeAnimationOptions }[] = [];
  const element = {
    ownerDocument: { defaultView: { matchMedia: (query: string) => ({ matches: matches.includes(query) }) } },
    animate: (frames: Keyframe[], options: KeyframeAnimationOptions) => {
      calls.push({ frames, options });
      return {};
    },
  };
  return { indicator: element as unknown as HTMLElement, calls };
}

const target = { x: 90, y: 4, width: 60, height: 20 };

void test("分段底板从实际中间帧伸展，回到目标尺寸", () => {
  const { indicator, calls } = recorder();
  animateSelection(indicator, { x: 34, y: 3, width: 45, height: 18 }, target, "x", false);
  const [{ frames, options }] = calls;
  assert.equal(frames[0].transform, "translate3d(-56px, -1px, 0) scale(0.75, 0.9)");
  assert.match(String(frames[1].transform), /scale\(1\.[0-9]+, 0\.85\)$/);
  assert.equal(frames[2].transform, "none");
  assert.deepEqual(options, { duration: 280, easing: "ease-in-out" });
});

void test("纵向键盘切换压缩横向厚度，窄屏使用较短键盘时长", () => {
  const { indicator, calls } = recorder(["(width < 992px)"]);
  animateSelection(indicator, { ...target, y: 88 }, target, "y", true);
  assert.match(String(calls[0].frames[1].transform), /scale\(0\.85, 1\.[0-9]+\)$/);
  assert.equal(calls[0].options.duration, 315);
});

void test("减少动态时仅淡入，强制配色保留静态标记", () => {
  const reduced = recorder(["(prefers-reduced-motion: reduce)"]);
  const forced = recorder(["(forced-colors: active)"]);
  const source = { ...target, x: 0 };
  animateSelection(reduced.indicator, source, target, "x", false);
  animateSelection(forced.indicator, source, target, "x", false);
  assert.deepEqual(reduced.calls[0].frames, [{ opacity: 0 }, { opacity: 1 }]);
  assert.equal(reduced.calls[0].options.duration, 150);
  assert.equal(forced.calls.length, 0);
});
