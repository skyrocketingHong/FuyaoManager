import { memo, useId, useEffect, useRef } from "react";

// Four interleaved point clouds. Each group moves as one layer, independently
// of viewport size. Fixed positions keep the first paint and login copy identical.
const clouds = Array.from({ length: 4 }, (_, band) =>
  Array.from({ length: 44 }, (_, i) => {
    const n = i * 4 + band;
    const x = 12 + n * 577 % 1190, y = 8 + (n * n * 13 + n * 47) % 690, r = i % 9 ? .95 : 1.75;
    return `M${x-r} ${y}a${r} ${r} 0 1 0 ${2*r} 0a${r} ${r} 0 1 0 ${-2*r} 0`;
  }).join(""));
const circuits = [
  { x: -11, y: 146, w: 483, h: 98, d: "M-10 148H130l38 38h96l56 56h150m-90 0 28-28h84" },
  { x: 642, y: 398, w: 620, h: 110, d: "M1260 506h-208l-64-64H814l-42-42H644m314 42-30 30h-70" },
  { x: -10, y: 552, w: 460, h: 70, d: "M-8 620h210l65-65h180" },
  { x: 844, y: 78, w: 376, h: 64, d: "M846 80h104l60 60h208" },
];

// Mounted only by full-page hosts. Never install an ambient renderer in cards.
export const TechnologyBackdrop = memo(function TechnologyBackdrop() {
  const prefix = useId();
  const field = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = field.current;
    if (!node) return;
    const root = node.closest<HTMLElement>("[data-ui-skin]") ?? document.documentElement;
    const shell = node.parentElement!;
    const sync = () => {
      root.toggleAttribute("data-tech-idle", document.hidden || shell.hasAttribute("data-signals-paused")
        || shell.hasAttribute("data-motion-paused"));
    };
    // Sample a short stretch once, never run a perpetual frame monitor.
    let frame = 0, start = 0, count = 0;
    function sample(now: number) {
      if (document.hidden || root.hasAttribute("data-tech-idle")) return;
      if (!start) start = now;
      if (++count < 36 && now - start < 1300) frame = requestAnimationFrame(sample);
      else root.toggleAttribute("data-tech-economy", now - start > 1150);
    }
    if (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2) root.setAttribute("data-tech-economy", "");
    else if (typeof requestAnimationFrame === "function" && !root.hasAttribute("data-ui-reduced-motion"))
      frame = requestAnimationFrame(sample);
    const observer = new MutationObserver(sync);
    // Only the shell can suspend its skin. Seasonal effects have their own playback state.
    observer.observe(shell, { attributes: true, attributeFilter: ["data-signals-paused", "data-motion-paused"] });
    document.addEventListener("visibilitychange", sync);
    sync();
    return () => {
      if (frame) cancelAnimationFrame(frame);
      root.removeAttribute("data-tech-economy");
      observer.disconnect();
      document.removeEventListener("visibilitychange", sync);
      root.removeAttribute("data-tech-idle");
    };
  }, []);
  return <div ref={field} className="tech-backdrop" aria-hidden="true">
    <svg viewBox="0 0 1200 700" preserveAspectRatio="xMidYMid slice" focusable="false" fill="currentColor">
      {clouds.map((points, i) => <path key={i} className="tech-dots" d={points} />)}
      {circuits.map(({ x, y, w, h, d }, i) => <svg key={i} x={x} y={y} width={w} height={h} viewBox={`${x} ${y} ${w} ${h}`}>
        <path d={d} stroke="currentColor" strokeWidth=".9" fill="none" opacity=".26" />
        <mask id={prefix + i} maskUnits="userSpaceOnUse" x={x} y={y} width={w} height={h}>
          <path d={d} fill="none" stroke="white" strokeWidth="1.6" />
        </mask>
        <g mask={`url(#${prefix + i})`}>
          <rect x={x} y={y} width="44" height={h} className="tech-current" style={{ animationDelay: -1.3 * i + "s" }} />
        </g>
      </svg>)}
      <g fill="none" stroke="currentColor" strokeWidth=".9">
        <path d="M318 242h4m144 0h6m338 200h8m166 0h8M264 555h6m678-475h5" strokeWidth="4" />
      </g>
      <g className="tech-drift" stroke="currentColor" strokeLinecap="round">
        <path d={Array.from({ length: 26 }, (_, i) => `M${i * 373 % 1200} ${i * 173 % 700}l${3 + i % 9} -2`).join("")} />
      </g>
    </svg>
    <span className="tech-orbit" />
    <span className="tech-horizon" />
  </div>;
});
