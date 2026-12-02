import { useEffect, useRef, useState } from "react";
import { makeSnowfield, startSnowfall } from "./snowfallMotion";
import "./snowfall.css";

const branches = [0, 60, 120, 180, 240, 300];

export default function Snowfall({ paused }: { paused: boolean }) {
  const field = useRef<HTMLDivElement>(null);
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
    {crystals.map(({ arm, diameter }, i) =>
      <svg key={i} className="platform-snow-crystal" viewBox="-12 -12 24 24" width={diameter} height={diameter}>
        {branches.map(angle => <path key={angle} d={arm} transform={`rotate(${angle})`} />)}
      </svg>)}
    <svg className="platform-snowbank" viewBox="0 0 360 20" preserveAspectRatio="none">
      <path ref={bank} d="M0 20H360Z" />
    </svg>
  </div>;
}
