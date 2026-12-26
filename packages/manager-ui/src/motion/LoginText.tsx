// Original line and word reveals from the login module (d6e466d77). The host
// picks the current caption so that the carousel and its text stay in sync.
import { useLayoutEffect, useMemo, useRef } from "react";

const easing = "cubic-bezier(0.22, 1, 0.36, 1)";
const lineDuration = 900;
const lineDelay = 150;
const lineStagger = 120;
const wordDuration = 700;
const wordDelay = 100;
const wordStagger = 90;
const wordSegmenter = typeof Intl.Segmenter === "function"
  ? new Intl.Segmenter(undefined, { granularity: "word" }) : null;

type LoginTextProps = { value: string; moving: boolean };

/** Reveal the actual wrapped lines without changing layout or duplicating the accessible name. */
export function LoginHeading({ value, moving }: LoginTextProps) {
  const text = useRef<HTMLSpanElement>(null);
  const reveal = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const source = text.current;
    const overlay = reveal.current;
    if (!moving || !source?.animate || !overlay) return;
    const { width, height } = source.getBoundingClientRect();
    const lineHeight = Number.parseFloat(getComputedStyle(source).lineHeight);
    const lines = Math.round(height / lineHeight);
    if (!Number.isFinite(lines) || lines < 1 || lines > 12) return;

    const animations: Animation[] = [];
    let observer: ResizeObserver | undefined;
    let stopped = false;
    const stop = () => {
      if (stopped) return;
      stopped = true;
      observer?.disconnect();
      for (const animation of animations) animation.cancel();
      overlay.replaceChildren();
    };
    try {
      // Each mask clips one rendered line of the same balanced text.
      for (let line = 0; line < lines; line++) {
        const top = line * lineHeight;
        const mask = document.createElement("span");
        const mover = document.createElement("span");
        const copy = document.createElement("span");
        Object.assign(mask.style, {
          position: "absolute", insetInline: "0", overflow: "hidden",
          insetBlockStart: `${top}px`, blockSize: `${lineHeight}px`,
        });
        Object.assign(mover.style, { position: "relative", display: "block", blockSize: "100%", overflow: "hidden" });
        Object.assign(copy.style, { position: "absolute", insetInline: "0", insetBlockStart: `${-top}px` });
        copy.textContent = value;
        mover.append(copy);
        mask.append(mover);
        overlay.append(mask);
        animations.push(mover.animate([{ translate: "0 110%" }, { translate: "0 0" }], {
          duration: lineDuration, delay: lineDelay + line * lineStagger, easing, fill: "backwards",
        }));
      }
      const conceal = source.animate([{ opacity: 0 }, { opacity: 0 }], lineDuration + lineDelay + (lines - 1) * lineStagger);
      animations.push(conceal);
      void conceal.finished.then(stop, stop);
      if (typeof ResizeObserver !== "undefined") {
        observer = new ResizeObserver(() => {
          const rect = source.getBoundingClientRect();
          if (rect.width !== width || rect.height !== height) stop();
        });
        observer.observe(source);
      }
    } catch {
      stop();
    }
    return stop;
  }, [value, moving]);

  return <span style={{ position: "relative", display: "block" }}>
    <span ref={text} data-login-text="" style={{ display: "block" }}>{value}</span>
    <span ref={reveal} data-dw-skip="" aria-hidden="true"
      style={{ position: "absolute", inset: 0, pointerEvents: "none", userSelect: "none" }} />
  </span>;
}

function splitWords(text: string) {
  const segments = wordSegmenter
    ? wordSegmenter.segment(text)
    : text.split(/(\s+)/u).filter(Boolean).map((segment) => ({
      segment, isWordLike: /[\p{L}\p{N}]/u.test(segment),
    }));
  const parts: { text: string; animate: boolean }[] = [];
  let pending = "";
  for (const { segment, isWordLike } of segments) {
    if (isWordLike) {
      const spacing = pending.match(/^\s+/u)?.[0] ?? "";
      if (spacing) parts.push({ text: spacing, animate: false });
      parts.push({ text: pending.slice(spacing.length) + segment, animate: true });
      pending = "";
      continue;
    }
    const previous = parts.at(-1);
    const opensWord = /^[\p{Ps}\p{Pi}]/u.test(segment) || (pending.length > 0 && /^["']$/u.test(segment));
    if (previous && segment.trim() && !pending.trim() && !opensWord) {
      previous.text += pending + segment;
      pending = "";
    } else {
      pending += segment;
    }
  }
  if (pending) {
    const previous = parts.at(-1);
    const animate = pending.trim().length > 0;
    if (previous && animate) previous.text += pending;
    else parts.push({ text: pending, animate });
  }
  return parts;
}

/** Keep the caption available for at least a second between automatic switches. */
export function LoginCaption({ value, moving, intervalMs }: LoginTextProps & { intervalMs?: number }) {
  const segments = useMemo(() => splitWords(value), [value]);
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (!moving || !ref.current?.animate) return;
    const words = ref.current.querySelectorAll<HTMLElement>("[data-login-text]");
    const budget = intervalMs === undefined ? Infinity : Math.max(0, intervalMs - 1000 - wordDelay - wordDuration);
    const stagger = Math.min(wordStagger, budget / Math.max(1, words.length - 1));
    const animations: Animation[] = [];
    const cancel = () => { for (const animation of animations) animation.cancel(); };
    try {
      for (const word of words) {
        animations.push(word.animate([
          { opacity: 0, filter: "blur(12px)" }, { opacity: 1, filter: "blur(0px)" },
        ], { duration: wordDuration, delay: wordDelay + animations.length * stagger, easing, fill: "backwards" }));
      }
    } catch {
      cancel();
    }
    return cancel;
  }, [value, moving, intervalMs]);

  return <span ref={ref}>{segments.map((segment, index) => segment.animate
    ? <span key={index} data-login-text="">{segment.text}</span> : segment.text)}</span>;
}
