import { useEffect, useRef, useState } from "react";
import { scrollFadeEdges } from "../motion/scrollFade";
import { scrollHorizontallyOnWheel } from "../motion/scrollWheel";

export function useToolbarScroll() {
  const scroll = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ top: false, bottom: false });
  useEffect(() => {
    const element = scroll.current;
    if (!element) return;
    const measure = () => {
      const rtl = getComputedStyle(element).direction === "rtl";
      const edges = scrollFadeEdges(rtl ? -element.scrollLeft : element.scrollLeft, element.clientWidth, element.scrollWidth);
      const next = rtl ? { top: edges.bottom, bottom: edges.top } : edges;
      setEdges((current) => current.top === next.top && current.bottom === next.bottom ? current : next);
    };
    const wheel = (event: WheelEvent) => scrollHorizontallyOnWheel(element, event);
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    if (content.current) observer.observe(content.current);
    element.addEventListener("wheel", wheel, { passive: false });
    element.addEventListener("scroll", measure, { passive: true });
    measure();
    return () => {
      observer.disconnect();
      element.removeEventListener("wheel", wheel);
      element.removeEventListener("scroll", measure);
    };
  }, []);
  return { scroll, content, left: edges.top, right: edges.bottom };
}
