import { useEffect, useId, useRef, useState } from "react";
import { makeSnowfield, snowbankHeight, startSnowfall } from "./snowfallMotion";
import "./snowfall.css";

const branches = [0, 60, 120, 180, 240, 300];

export default function Snowfall({ paused }: { paused: boolean }) {
  const field = useRef<HTMLDivElement>(null);
  const bankId = useId();
  const bank = useRef<SVGPathElement>(null);
  const motion = useRef<ReturnType<typeof startSnowfall>>(undefined);
  const [crystals] = useState(() => makeSnowfield(window.innerWidth));

  useEffect(() => {
    const layer = field.current;
    const ridge = bank.current;
    if (!layer || !ridge) return;
    motion.current = startSnowfall(layer, ridge, crystals);
    return () => { motion.current?.stop(); motion.current = undefined; };
  }, [crystals]);

  useEffect(() => { motion.current?.setPaused(paused); }, [paused]);

  return <div ref={field} className="platform-snowfield">
    {crystals.map(({ arm, diameter, ink, weight, sheen }, i) =>
      <svg key={i} className="platform-snow-crystal" data-near={sheen ? true : undefined} viewBox="-12 -12 24 24" width={diameter} height={diameter}>
        {branches.map(angle => <path key={angle} className="crystal-arm" d={arm} strokeWidth={weight} opacity={ink} transform={`rotate(${angle})`} />)}
        {sheen && <g transform={`rotate(${sheen.angle})`}>
          <g className="snow-gleam" style={{ animationDuration: `${sheen.duration}s`, animationDelay: `${sheen.delay}s` }}>
            <path className="snow-facet" d={arm} pathLength="1" />
            <path className="snow-glint" d="M0 -11.4Q.18 -9.05 1.7 -8.8Q.18 -8.57 0 -6.65Q-.18 -8.57 -1.7 -8.8Q-.18 -9.05 0 -11.4Z" />
          </g>
        </g>}
      </svg>)}
    <svg className="platform-snowbank" viewBox={`0 0 360 ${snowbankHeight}`} preserveAspectRatio="none">
      <defs>
        <path ref={bank} id={bankId} className="platform-snowbank-ridge" vectorEffect="non-scaling-stroke" />
        <linearGradient id={`${bankId}-ice`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop className="snowbank-crest" offset="0%" />
          <stop className="snowbank-powder" offset="38%" />
          <stop className="snowbank-shade" offset="100%" />
        </linearGradient>
      </defs>
      <use className="snowbank-back" href={`#${bankId}`} fill={`url(#${bankId}-ice)`} />
      <use className="snowbank-fold" href={`#${bankId}`} transform="translate(-4.5 8.4) scale(1.025 .70)" />
      <use className="snowbank-front" href={`#${bankId}`} transform="translate(-7.2 15.4) scale(1.04 .45)" />
    </svg>
  </div>;
}
