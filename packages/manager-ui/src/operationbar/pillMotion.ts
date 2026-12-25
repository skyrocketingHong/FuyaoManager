import { defaults, motion, standard, timing } from "../motion/motionTokens";

const pillSettings = () => typeof document === "undefined" ? defaults("menu") : motion("menu");
const closeEasing = "ease-in";
export type PillRect = Pick<DOMRect, "left" | "top" | "width" | "height">;
export type PillTransform = { x: number; y: number; scaleX: number; scaleY: number };
export const expandedPillTransform: PillTransform = { x: 0, y: 0, scaleX: 1, scaleY: 1 };

export function pillMotionDuration(touch: boolean, keyboard: boolean, closing = false) {
  const t = pillSettings();
  return (closing ? keyboard ? 120 : touch ? 160 : 150 : keyboard ? 180 : t.duration) * t.speed;
}

export function measurePillAttachment(surface: PillRect, origin: PillRect, radius: number) {
  if (surface.width <= 0 || surface.height <= 0 || origin.width <= 0 || origin.height <= 0) return;
  const surfaceRight = surface.left + surface.width, surfaceBottom = surface.top + surface.height;
  const originRight = origin.left + origin.width, originBottom = origin.top + origin.height;
  const below = surface.top + surface.height / 2 >= origin.top + origin.height / 2;
  const gap = below ? surface.top - originBottom : origin.top - surfaceBottom;
  const jointLeft = Math.max(surface.left, origin.left), jointRight = Math.min(surfaceRight, originRight);
  const overhang = Math.min(radius, 12);
  if (gap < -2 || gap > 32 || jointRight - jointLeft < 8 ||
      origin.left < surface.left - overhang || originRight > surfaceRight + overhang) return;
  const left = jointLeft - surface.left, right = surfaceRight - jointRight;
  const depth = Math.max(0, gap);
  const shoulder = Math.min(depth, radius);
  const leftWing = left < 1 ? 0 : Math.min(left, shoulder);
  const rightWing = right < 1 ? 0 : Math.min(right, shoulder);
  return { side: below ? "below" : "above", left, width: jointRight - jointLeft, depth,
    leftWing, rightWing,
    squareLeft: left < radius, squareRight: right < radius } as const;
}

export function collapsedPillTransform(surface: PillRect, trigger: PillRect): PillTransform | undefined {
  if (surface.width <= 0 || surface.height <= 0 || trigger.width <= 0 || trigger.height <= 0) return;
  const below = surface.top + surface.height / 2 >= trigger.top + trigger.height / 2;
  const overlapLeft = Math.max(surface.left, trigger.left);
  const overlapRight = Math.min(surface.left + surface.width, trigger.left + trigger.width);
  const anchorCenterX = overlapRight > overlapLeft
    ? (overlapLeft + overlapRight) / 2 - surface.left
    : Math.max(0, Math.min(surface.width, trigger.left + trigger.width / 2 - surface.left));
  const anchorY = below ? 0 : surface.height;
  const t = pillSettings();
  const scaleX = .96;
  const scaleY = surface.width > 520 || surface.height > 360 ? .96 : t.scale;
  const shiftY = below ? -t.offset : t.offset;
  return {
    x: anchorCenterX * (1 - scaleX),
    y: anchorY * (1 - scaleY) + shiftY,
    scaleX, scaleY,
  };
}

export function untransformedPillRect(rect: PillRect, transform: PillTransform): PillRect {
  return { left: rect.left - transform.x, top: rect.top - transform.y,
    width: rect.width / transform.scaleX, height: rect.height / transform.scaleY };
}

// Retarget from the displayed bounds when the placement engine moves or resizes the panel.
export function rebasePillTransform(transform: PillTransform, previous: PillRect, next: PillRect): PillTransform {
  return { x: previous.left + transform.x - next.left, y: previous.top + transform.y - next.top,
    scaleX: previous.width * transform.scaleX / next.width, scaleY: previous.height * transform.scaleY / next.height };
}

export function samePillTransform(a: PillTransform, b: PillTransform) {
  return Math.abs(a.x - b.x) < 0.25 && Math.abs(a.y - b.y) < 0.25 &&
    Math.abs(a.scaleX - b.scaleX) < 0.001 && Math.abs(a.scaleY - b.scaleY) < 0.001;
}

function transformFrame(pose: PillTransform): Keyframe {
  return { transform: `translate(${pose.x}px, ${pose.y}px) scale(${pose.scaleX}, ${pose.scaleY})`, transformOrigin: "0 0" };
}

export function animatePillTransform(node: Pick<HTMLElement, "animate">, body: Pick<HTMLElement, "animate"> | null,
  from: PillTransform, to: PillTransform, {
    reducedMotion, closing, duration, initialOpacity, initialBodyOpacity, remaining, anchor, large,
  }: {
    reducedMotion: boolean; closing: boolean; duration: number; initialOpacity: number;
    initialBodyOpacity?: number; remaining: number; large?: boolean;
    anchor?: { side: "below" | "above"; joint?: Pick<HTMLElement, "animate"> };
  }) {
  if (!reducedMotion && samePillTransform(from, to)) return;
  const t = pillSettings();
  const options: KeyframeAnimationOptions = {
    duration: duration * Math.max(0.35, Math.min(1, remaining)),
    easing: closing ? closeEasing : large ? standard : timing("menu", t).easing,
    fill: "both",
  };
  const animations: Animation[] = [];
  try {
    if (reducedMotion) {
      const fade = node.animate([{ opacity: initialOpacity }, { opacity: closing ? 0 : 1 }],
        { duration: 120, easing: "ease-out", fill: "both" });
      return { finished: fade.finished, cancel: () => fade.cancel() };
    }
    const surfaceFrames: Keyframe[] = closing
      ? [
          { ...transformFrame(from), opacity: initialOpacity, offset: 0 },
          { ...transformFrame(to), opacity: 0, offset: 1 },
        ]
      : [
          { ...transformFrame(from), opacity: initialOpacity, offset: 0 },
          { opacity: 1, offset: 0.45 },
          { ...transformFrame(to), opacity: 1, offset: 1 },
        ];
    const animation = node.animate(surfaceFrames, options);
    animations.push(animation);
    const bodyStart = initialBodyOpacity ?? initialOpacity;
    if (body) {
      const shift = (anchor?.side === "above" ? 1 : -1) * t.offset * (1 - bodyStart) + "px";
      const bodyFrames: Keyframe[] = closing
        ? [
            { opacity: bodyStart, offset: 0 },
            { opacity: 0, offset: 0.7 },
            { opacity: 0, offset: 1 },
          ]
        : [
            { opacity: bodyStart, transform: `translateY(${shift})`, offset: 0 },
            { opacity: 1, transform: "translateY(0px)", offset: 1 },
          ];
      const delay = closing || bodyStart > 0 ? 0 : t.stagger * t.speed;
      animations.push(body.animate(bodyFrames, delay ? { ...options, delay, duration: Math.max(1, Number(options.duration) - delay), easing: standard } : options));
    }
    if (anchor?.joint) {
      const jointOrigin = anchor.side === "above" ? "50% 0%" : "50% 100%";
      const jointFrames: Keyframe[] = closing
        ? [
            { opacity: 1, transform: "scaleY(1)", transformOrigin: jointOrigin, offset: 0 },
            { opacity: 0, transform: "scaleY(0.35)", transformOrigin: jointOrigin, offset: 1 },
          ]
        : [
            { opacity: 0, transform: "scaleY(0.35)", transformOrigin: jointOrigin, offset: 0 },
            { opacity: 1, transform: "scaleY(1)", transformOrigin: jointOrigin, offset: 1 },
          ];
      animations.push(anchor.joint.animate(jointFrames, options));
    }
    return { finished: animation.finished, cancel: () => animations.forEach((entry) => entry.cancel()) };
  } catch {
    animations.forEach((entry) => entry.cancel());
    return;
  }
}
