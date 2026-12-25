import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "vitest";
import assert from "node:assert/strict";
import {
  animatePillTransform, collapsedPillTransform, expandedPillTransform, measurePillAttachment, pillMotionDuration, rebasePillTransform,
  untransformedPillRect,
} from "../src/operationbar/pillMotion";

type Call = { frames: Keyframe[] | PropertyIndexedKeyframes | null; options?: number | KeyframeAnimationOptions };

function near(actual: number, expected: number) {
  assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} ≠ ${expected}`);
}

function tracker(calls: Call[], animation: Animation) {
  return { animate: (frames: Keyframe[] | PropertyIndexedKeyframes | null, options?: number | KeyframeAnimationOptions) => {
    calls.push({ frames, options });
    return animation;
  } };
}

test("胶囊面板从与按钮的重叠中心按轴压缩并向按钮靠近 6px，上翻时锚定底边", () => {
  const surface = { left: 390, top: 48, width: 310, height: 190 };
  const trigger = { left: 604, top: 10, width: 96, height: 32 };
  // 重叠区间 604 至 700 的中点在变换前后保持不动，面板顶边上移 6px。
  const below = collapsedPillTransform(surface, trigger)!;
  near(below.x + 0.96 * (652 - surface.left), 652 - surface.left);
  near(below.y, -6);
  assert.deepEqual([below.scaleX, below.scaleY], [0.96, 0.86]);
  // 按钮在面板下方时锚定底边，底边下移 6px。
  const above = collapsedPillTransform(surface, { ...trigger, left: 390, top: 242 })!;
  near(above.x + 0.96 * (438 - surface.left), 438 - surface.left);
  near(above.y + 0.86 * surface.height, surface.height + 6);
  // 按钮比面板宽时只取重叠部分，不放大面板。
  const wide = collapsedPillTransform(surface, { ...trigger, width: 320 })!;
  near(wide.x, below.x);
  assert.deepEqual([wide.scaleX, wide.scaleY], [0.96, 0.86]);
  // 没有横向重叠时锚点收在面板边缘内。
  const apart = collapsedPillTransform(surface, { ...trigger, left: 800 })!;
  near(apart.x + 0.96 * surface.width, surface.width);
  // 大面板的起步比例提高到 96%。
  assert.equal(collapsedPillTransform({ ...surface, width: 540 }, trigger)?.scaleX, 0.96);
  assert.equal(collapsedPillTransform({ ...surface, height: 380 }, trigger)?.scaleY, 0.96);
  assert.equal(collapsedPillTransform(surface, { ...trigger, width: 0 }), undefined);
});

test("连接形状使用真实按钮边界和接缝，支持左右对齐、翻转及无重合回退", () => {
  const surface = { left: 390, top: 48, width: 310, height: 190 };
  const origin = { left: 604, top: 10, width: 96, height: 32 };
  assert.deepEqual(measurePillAttachment(surface, origin, 12), {
    side: "below", left: 214, width: 96, depth: 6, leftWing: 6, rightWing: 0, squareLeft: false, squareRight: true,
  });
  assert.deepEqual(measurePillAttachment(surface, { ...origin, left: 390, top: 242 }, 12), {
    side: "above", left: 0, width: 96, depth: 4, leftWing: 0, rightWing: 4, squareLeft: true, squareRight: false,
  });
  assert.equal(measurePillAttachment(surface, { ...origin, left: 701 }, 12), undefined);
  assert.equal(measurePillAttachment(surface, { ...origin, top: -40 }, 12), undefined);
  assert.equal(measurePillAttachment(surface, { ...origin, width: 0 }, 12), undefined);
  assert.equal(measurePillAttachment(surface, { ...origin, left: surface.left - 15 }, 20), undefined);
});

test("布局尺寸改变时，反向或重定目标从当前可见矩形继续", () => {
  const layout = { left: 100, top: 54, width: 300, height: 180 };
  const moved = { left: 110, top: 80, width: 320, height: 240 };
  const current = { x: 80, y: -4, scaleX: 0.5, scaleY: 0.25 };
  const view = { left: 180, top: 50, width: 150, height: 45 };
  assert.deepEqual(untransformedPillRect(view, current), layout);
  assert.deepEqual(rebasePillTransform(current, layout, moved), { x: 70, y: -30, scaleX: 150 / 320, scaleY: 45 / 240 });
});

test("胶囊面板缩放渐显，正文淡入并向远离按钮的一侧归位，收起时先隐去正文", () => {
  const from = { x: 172, y: -5, scaleX: 0.2, scaleY: 0.15 };
  const to = expandedPillTransform;
  let cancelled = 0;
  const animation = { finished: Promise.resolve(), cancel: () => { cancelled++; } } as unknown as Animation;
  const surfaceCalls: Call[] = [], bodyCalls: Call[] = [];
  const surface = tracker(surfaceCalls, animation), body = tracker(bodyCalls, animation);
  const options = { reducedMotion: false, closing: false, duration: 300, initialOpacity: 0, remaining: 1 };
  const opening = animatePillTransform(surface, body, from, to, options);
  assert.equal(opening?.finished, animation.finished);
  const enter = { duration: 300, easing: "cubic-bezier(0.2, 1.45, 0.35, 1)", fill: "both" };
  // 面板走过 45% 时完全不透明，位移和缩放走完整个过程。
  assert.deepEqual(surfaceCalls, [{ frames: [
    { transform: "translate(172px, -5px) scale(0.2, 0.15)", transformOrigin: "0 0", opacity: 0, offset: 0 },
    { opacity: 1, offset: 0.45 },
    { transform: "translate(0px, 0px) scale(1, 1)", transformOrigin: "0 0", opacity: 1, offset: 1 },
  ], options: enter }]);
  // 面板在按钮下方时正文从上方 6px 归位。
  assert.deepEqual(bodyCalls, [{ frames: [
    { opacity: 0, transform: "translateY(-6px)", offset: 0 },
    { opacity: 1, transform: "translateY(0px)", offset: 1 },
  ], options: { ...enter, delay: 25, duration: 275, easing: "cubic-bezier(0.22, 1, 0.36, 1)" } }]);
  opening?.cancel();
  assert.equal(cancelled, 2);

  surfaceCalls.length = bodyCalls.length = 0;
  animatePillTransform(surface, body, from, to, { ...options, anchor: { side: "above" } });
  // 面板在按钮上方时正文从下方 4px 归位。
  assert.equal((bodyCalls[0].frames as Keyframe[])[0].transform, "translateY(6px)");

  surfaceCalls.length = bodyCalls.length = 0;
  const closing = animatePillTransform(surface, body, to, from, {
    ...options, closing: true, initialOpacity: 0.6, initialBodyOpacity: 0.8, remaining: 0.5, anchor: { side: "above" },
  });
  assert.equal(closing?.finished, animation.finished);
  const exit = { duration: 150, easing: "ease-in", fill: "both" };
  assert.deepEqual(surfaceCalls, [{ frames: [
    { transform: "translate(0px, 0px) scale(1, 1)", transformOrigin: "0 0", opacity: 0.6, offset: 0 },
    { transform: "translate(172px, -5px) scale(0.2, 0.15)", transformOrigin: "0 0", opacity: 0, offset: 1 },
  ], options: exit }]);
  // 正文从当前不透明度退场，走过 70% 时完全隐去。
  assert.deepEqual(bodyCalls, [{ frames: [{ opacity: 0.8, offset: 0 }, { opacity: 0, offset: 0.7 }, { opacity: 0, offset: 1 }], options: exit }]);
  // 关键帧只含位移、缩放和透明度，展收期间不裁切触发器。
  for (const call of [...surfaceCalls, ...bodyCalls])
    for (const frame of call.frames as Keyframe[])
      assert.ok(Object.keys(frame).every((key) => ["transform", "transformOrigin", "offset", "opacity"].includes(key)));

  surfaceCalls.length = bodyCalls.length = 0;
  cancelled = 0;
  const unavailable = { animate() { throw new Error("animation unavailable"); } };
  assert.equal(animatePillTransform(unavailable, body, from, to, options), undefined);
  // 正文动画不可用时取消已经启动的面板动画。
  assert.equal(animatePillTransform(surface, { animate() { throw new Error("body unavailable"); } }, from, to, options), undefined);
  assert.equal(cancelled, 1);
  assert.equal(animatePillTransform(surface, body, from, from, options), undefined);
  assert.equal(surfaceCalls.length, 1);
  animatePillTransform(surface, body, from, to, { ...options, reducedMotion: true, initialOpacity: 0.35 });
  assert.deepEqual(surfaceCalls[1], { frames: [{ opacity: 0.35 }, { opacity: 1 }],
    options: { duration: 120, easing: "ease-out", fill: "both" } });
  assert.equal(bodyCalls.length, 0);
  assert.deepEqual([pillMotionDuration(false, false), pillMotionDuration(true, false), pillMotionDuration(false, true)], [360, 360, 180]);
  assert.deepEqual([pillMotionDuration(false, false, true), pillMotionDuration(true, false, true), pillMotionDuration(false, true, true)], [150, 160, 120]);
});

test("连接层贴着面板的一端向按钮生长并渐显，收起时缩回", () => {
  const animation = { finished: Promise.resolve(), cancel() {} } as unknown as Animation;
  const jointCalls: Call[] = [], bodyCalls: Call[] = [];
  const surface = { animate: () => animation };
  const body = tracker(bodyCalls, animation), joint = tracker(jointCalls, animation);
  const from = { x: 18.34, y: -6, scaleX: 0.93, scaleY: 0.93 }, to = expandedPillTransform;
  for (const side of ["below", "above"] as const) {
    const edge = side === "below" ? "50% 100%" : "50% 0%";
    const options = { reducedMotion: false, duration: 240, initialOpacity: 0, remaining: 1, anchor: { side, joint } };
    animatePillTransform(surface, body, from, to, { ...options, closing: false });
    assert.deepEqual(jointCalls, [{ frames: [
      { opacity: 0, transform: "scaleY(0.35)", transformOrigin: edge, offset: 0 },
      { opacity: 1, transform: "scaleY(1)", transformOrigin: edge, offset: 1 },
    ], options: { duration: 240, easing: "cubic-bezier(0.2, 1.45, 0.35, 1)", fill: "both" } }]);
    assert.equal((bodyCalls.at(-1)?.frames as Keyframe[])[0].transform, `translateY(${side === "below" ? -6 : 6}px)`);
    jointCalls.length = 0;
    animatePillTransform(surface, body, to, from, { ...options, closing: true, initialOpacity: 1 });
    assert.deepEqual(jointCalls, [{ frames: [
      { opacity: 1, transform: "scaleY(1)", transformOrigin: edge, offset: 0 },
      { opacity: 0, transform: "scaleY(0.35)", transformOrigin: edge, offset: 1 },
    ], options: { duration: 240, easing: "ease-in", fill: "both" } }]);
    jointCalls.length = 0;
  }
  // 浮层没有接合时不为连接层生成动画。
  animatePillTransform(surface, body, from, to, { reducedMotion: false, closing: false, duration: 240, initialOpacity: 0, remaining: 1 });
  assert.equal(jointCalls.length, 0);
});

test("按钮和父级关闭都沿受控状态退场，保留输入的胶囊使用同一弹层", () => {
  const component = readFileSync(resolve(process.cwd(), "src/operationbar/StatusPopover.tsx"), "utf8");
  assert.match(component, /const closing = !open && visible/);
  assert.match(component, /if \(open\) setVisible\(true\)/);
  assert.match(component, /const target = closing \? collapsed : expandedPillTransform/);
  assert.match(component, /const from = active \? rebasePillTransform\(transform, active\.layout, layout\)/);
  assert.match(component, /if \(first && open && !panel\.contains\(panel\.ownerDocument\.activeElement\)\) panel\.focus/);
  assert.match(component, /const retained = retainFocusedContent && !open && !closing/);
  assert.match(component, /<Popover open=\{open \|\| closing\}[\s\S]*?destroyOnHidden=\{false\}/);
  assert.match(component, /root: \{ display: "block", position: "fixed", top: 0, right: "auto", bottom: "auto", left: 0, width: 1, height: 1/);
  assert.match(component, /inert=\{!open && !retainFocusedContent\}/);
});

test("首次展开等待弹层定位，尺寸已经可量测时也不提前播放", () => {
  const component = readFileSync(resolve(process.cwd(), "src/operationbar/StatusPopover.tsx"), "utf8");
  assert.match(component, /popup\.getBoundingClientRect\(\)[\s\S]*?right <= 0 \|\| bottom <= 0 \|\| left >= viewport\.clientWidth \|\| top >= viewport\.clientHeight[\s\S]+?return;[\s\S]+?const layout = untransformedPillRect/);
  assert.match(component, /position\?\.observe\(popup, \{ attributes: true, attributeFilter: \["style", "class"\] \}\)/);
  assert.match(component, /samePillRect\(lastLayout, layout\) && samePillRect\(lastOrigin, originRect\)\) return/);
});

test("胶囊独立装饰层按系统偏好启用动效，关闭动画时保留可见描边", () => {
  const component = readFileSync(resolve(process.cwd(), "src/operationbar/StatusPopover.tsx"), "utf8");
  const capsule = readFileSync(resolve(process.cwd(), "src/operationbar/StatusCapsule.tsx"), "utf8");
  const effects = readFileSync(resolve(process.cwd(), "src/operationbar/StatusTriggerEffects.tsx"), "utf8");
  const css = readFileSync(resolve(process.cwd(), "src/operationbar/statusPopover.css"), "utf8");
  assert.doesNotMatch(component, /firstElementChild\?\.animate/);
  assert.match(component, /motion=\{\{ motionName: "" \}\}/);
  // 装饰层是触发按钮的兄弟节点，进度追光按活动的语义色调取色。
  assert.match(component, /<\/Button>\s*<StatusTriggerEffects effect=\{effect\} progress=\{activity\?\.progress\} tone=\{activity\?\.tone\} \/>/);
  // 横向操作条把装饰层放在外框末尾，覆盖触发按钮和内联操作，外框按效果种类着色。
  assert.match(capsule, /data-expanded=\{open \? "" : undefined\} data-capsule-effect=\{effect\?\.kind\}/);
  assert.match(capsule, /\{actions\}<\/div>\s*<\/div>\s*<StatusTriggerEffects effect=\{effect\} \/>\s*<\/div>;/);
  assert.doesNotMatch(capsule, /<\/Button>\s*<StatusTriggerEffects/);
  assert.match(effects, /className="status-trigger-effects" aria-hidden="true"/);
  // 流光边框由样式绘制，不再取用组件库的 BorderBeam。
  assert.doesNotMatch(effects, /BorderBeam/);
  assert.match(effects, /effect\?\.kind === "border-beam" && <span className="status-trigger-beam">\s*<span className="status-trigger-beam-ring">\s*<span className="status-trigger-beam-tail status-trigger-beam-tail--primary" \/>/);
  assert.match(effects, /className="status-trigger-beam-head status-trigger-beam-head--primary"/);
  assert.match(effects, /className="status-trigger-pulse"/);
  assert.match(css, /\.status-trigger-effects\s*\{[^}]*position: absolute;[^}]*z-index: 1;[^}]*pointer-events: none/);
  assert.match(css, /\.status-trigger-progress-chase,\s*\.status-trigger-progress-chase-scope,\s*\.status-trigger-progress-chase-ring,\s*\.status-trigger-beam,\s*\.status-trigger-beam-ring\s*\{[^}]*pointer-events: none/);
  const [staticStyles, motionStyles] = css.split("@media (prefers-reduced-motion: no-preference)");
  // 关闭动画或浏览器不支持追光时保留可见描边：进度为实线，流光为 1.75px 的内描边。
  assert.match(staticStyles, /\.status-trigger-effects > \.status-trigger-progress\s*\{[^}]*inset: var\(--status-progress-inset\);[^}]*fill: none/);
  assert.match(staticStyles, /\.status-trigger-progress-fill\s*\{[^}]*stroke-width: var\(--status-progress-stroke\);[^}]*stroke-dasharray: 100 100/);
  assert.match(staticStyles, /\.status-trigger-beam\s*\{\s*box-shadow: inset 0 0 0 1\.75px var\(--capsule-beam-vivid\);\s*\}/);
  assert.match(staticStyles, /\.status-trigger-beam-ring,\s*\.status-trigger-beam-head\s*\{\s*display: none;\s*\}/);
  assert.match(staticStyles, /\.status-trigger-progress-chase\s*\{\s*display: none;/);
  assert.doesNotMatch(staticStyles, /transition:/);
  assert.match(motionStyles, /transition: stroke-dashoffset var\(--motion-slow, 300ms\) cubic-bezier\(0\.22, 1, 0\.36, 1\)/);
  assert.match(staticStyles, /inset: -4px;[^}]*opacity: 0\.6/);
  assert.match(staticStyles, /\.status-trigger-pulse::after \{ display: none; \}/);
  // 系统允许动效且浏览器支持遮罩合成与 offset-path 时才播放流光和追光。
  assert.match(motionStyles, /@supports \(\(mask-composite: exclude\) or \(-webkit-mask-composite: xor\)\) and \(offset-path: inset\(1px round 999px\)\) \{[\s\S]*?\.status-trigger-beam \{\s*box-shadow: none;\s*\}/);
  assert.match(motionStyles, /\.status-trigger-progress-chase \{\s*display: block;/);
  // 强制配色下关闭流光和追光，进度线改用系统高亮色。
  assert.match(css, /@media \(forced-colors: active\) \{[\s\S]*?\.status-trigger-beam-ring,\s*\.status-trigger-beam-head,\s*\.status-trigger-progress-chase \{ display: none; \}\s*\.status-trigger-progress-fill \{ stroke: Highlight; \}/);
  assert.doesNotMatch(staticStyles, /animation:/);
  assert.match(css, /capsule-pulse-ring 1600ms ease-out infinite/);
  assert.match(css, /animation-delay: -800ms/);
  assert.match(css, /scale: 1\.8; opacity: 0/);
});

test("巡检进度线以按钮边框内缘为基准，并随实际胶囊尺寸保持圆弧", () => {
  const css = readFileSync(resolve(process.cwd(), "src/operationbar/statusPopover.css"), "utf8");
  const progressStyles = css.match(/\.status-trigger-effects > \.status-trigger-progress \{([^}]*)\}/)?.[1];
  assert.ok(progressStyles);
  // 进度线的中心落在 1px 按钮描边的内缘上。
  assert.match(progressStyles, /--status-progress-stroke: 2\.25px;/);
  assert.match(progressStyles, /--status-progress-inset: 1px;/);
  assert.match(progressStyles, /inset: var\(--status-progress-inset\);/);
  assert.match(progressStyles, /width: calc\(100% - 2 \* var\(--status-progress-inset\)\);/);
  assert.match(progressStyles, /height: calc\(100% - 2 \* var\(--status-progress-inset\)\);/);
  assert.match(css, /\.status-trigger-progress-fill \{[^}]*stroke-width: var\(--status-progress-stroke\);/);
  assert.match(css, /\.status-trigger-progress rect \{\s*rx: var\(--status-progress-radius\);\s*ry: var\(--status-progress-radius\);/);
  // 进度为 0 时不画已完成的弧段。
  assert.match(css, /\.status-trigger-progress\[data-empty\] :is\(\.status-trigger-progress-glow, \.status-trigger-progress-fill\) \{\s*opacity: 0;/);
  assert.match(css, /@supports \(container-type: size\) and \(width: 1cqw\) \{[\s\S]*?\.status-trigger-effects \{ container-type: size; \}[\s\S]*?calc\(min\(50cqw, 50cqh\) - var\(--status-progress-inset\)\)/);
});

test("连接层和按钮使用同一材质，装饰接缝不夺取点击和焦点", () => {
  const component = readFileSync(resolve(process.cwd(), "src/operationbar/StatusPopover.tsx"), "utf8");
  const css = readFileSync(resolve(process.cwd(), "src/operationbar/statusPopover.css"), "utf8");
  assert.match(component, /const preferred = attachmentRef\?\.current \?\? button/);
  assert.match(component, /if \(!shape && button && button !== preferred\)[\s\S]*?originRect = button.getBoundingClientRect\(\);\s*shape = measurePillAttachment\(layout, originRect, radius\)/);
  assert.match(component, /origin.dataset.statusPopoverAttachment = shape.side/);
  assert.match(component, /delete paintedOrigin.dataset.statusPopoverAttachment/);
  assert.match(component, /className="status-popover-joint" aria-hidden="true"/);
  assert.match(component, /content: "status-popover-content-slot"/);
  assert.match(css, /\.status-popover-surface \.status-popover-content-slot \{ position: static; \}/);
  assert.match(css, /\[data-status-popover-panel\] \.status-popover-joint\s*\{[^}]*--status-capsule-border[^}]*--status-capsule-surface[^}]*pointer-events: none/);
  assert.match(css, /\.status-popover-surface \{[^}]*corner-shape: var\(--surface-corner-shape, superellipse\(2\)\)/);
  // 收起时按钮先解除接合，面板沿原路径收回。
  assert.match(component, /if \(closing\) \{\s*clearOrigin\(\);\s*\} else \{[\s\S]*?origin\.dataset\.statusPopoverAttachment = shape\.side/);
  // 凹角由连接区两翼的径向渐变绘制：描边色带 0.5px，翼片与连接区重叠 1px 以消除接缝。
  assert.match(css, /\.status-popover-joint::before \{ right: calc\(100% - 1px\); \}/);
  assert.match(css, /\.status-popover-joint::after \{[\s\S]*?left: calc\(100% - 1px\);/);
  assert.match(css, /radial-gradient\(circle at var\(--status-wing-corner\),\s*transparent calc\(var\(--status-wing\) - 1\.25px\),\s*var\(--status-capsule-border, var\(--border\)\) calc\(var\(--status-wing\) - 0\.75px\) calc\(var\(--status-wing\) - 0\.25px\),/);
});
