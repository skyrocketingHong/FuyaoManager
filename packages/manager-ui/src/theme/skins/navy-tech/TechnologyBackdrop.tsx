import { theme } from "antd";
import { memo, useEffect, useRef } from "react";

// Four interleaved point clouds. Each group moves as one layer, independently
// of viewport size. Fixed positions keep the first paint and login copy identical.
const clouds = Array.from({ length: 4 }, (_, band) =>
  Array.from({ length: 44 }, (_, i) => {
    const n = i * 4 + band;
    return <circle key={n} cx={12 + (n * 577 % 1190)} cy={8 + (n * n * 13 + n * 47) % 690}
      r={i % 9 ? .95 : 1.75} />;
  }));
const circuit = "M-10 148H130l38 38h96l56 56h150m-90 0 28-28h84M1260 506h-208l-64-64H814l-42-42H644m314 42-30 30h-70M-8 620h210l65-65h180M846 80h104l60 60h208";

// Mounted only by full-page hosts. Never install an ambient renderer in cards.
export const TechnologyBackdrop = memo(function TechnologyBackdrop() {
  const { token } = theme.useToken();
  const active = "managerSkin" in token && token.managerSkin === "navy-tech";
  const field = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = field.current;
    if (!active || !node) return;
    const root = document.documentElement;
    const shell = node.parentElement!;
    const sync = () => {
      root.toggleAttribute("data-tech-idle", document.hidden || shell.hasAttribute("data-signals-paused")
        || shell.hasAttribute("data-motion-paused") || !!shell.querySelector("[data-decoration-stage][data-available][data-effects-paused]"));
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
    observer.observe(shell, { subtree: true, attributes: true,
      attributeFilter: ["data-signals-paused", "data-motion-paused", "data-effects-paused", "data-available"] });
    document.addEventListener("visibilitychange", sync);
    sync();
    return () => {
      if (frame) cancelAnimationFrame(frame);
      root.removeAttribute("data-tech-economy");
      observer.disconnect();
      document.removeEventListener("visibilitychange", sync);
      root.removeAttribute("data-tech-idle");
    };
  }, [active]);
  if (!active) return null;
  return <div ref={field} className="tech-backdrop" aria-hidden="true">
    <svg viewBox="0 0 1200 700" preserveAspectRatio="xMidYMid slice" focusable="false" fill="currentColor">
      {clouds.map((points, i) => <g key={i} className="tech-dots">{points}</g>)}
      <g fill="none" stroke="currentColor" strokeWidth=".9">
        <path d={circuit} opacity=".26" />
        <path d={circuit} className="tech-current" pathLength="100" strokeDasharray="2 .5 .15 22.35" strokeWidth="1.6" />
        <path d="M318 242h4m144 0h6m338 200h8m166 0h8M264 555h6m678-475h5" strokeWidth="4" />
      </g>
      <g className="tech-drift" stroke="currentColor" strokeLinecap="round">
        {Array.from({ length: 26 }, (_, i) => <path key={i} d={`M${i * 373 % 1200} ${i * 173 % 700}l${3 + i % 9} -2`} />)}
      </g>
    </svg>
    <span className="tech-orbit" />
    <span className="tech-horizon" />
  </div>;
});
