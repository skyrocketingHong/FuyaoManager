import "./platformMasthead.css";

const track = "M1 27H88L100 15H256L269 28H343L351 20H378L395 37H420";

function Wing() {
  return <svg className="platform-masthead-wing" viewBox="0 0 420 40" preserveAspectRatio="none"
    fill="none" stroke="currentColor" aria-hidden="true" focusable="false">
    <path className="masthead-rule" d="M0 20H414" />
    <g className="masthead-circuit">
      <path d={track} opacity=".62" />
      <path opacity=".32" d="M0 11H280L286 17H331L339 9H388L405 26H420M54 34H147L154 27H236" />
      <path d="M116 20H237" strokeDasharray="1 5" strokeWidth="4" opacity=".6" />
      <path d="M268 33H343M383 17L403 37" strokeWidth="2" opacity=".72" />
      <path d="M296 21l5 5m1-5 5 5m1-5 5 5m1-5 5 5" strokeWidth="2.5" />
      <path d="M350 23h23l9 9h-16l-4-4h-17z" stroke="none" fill="currentColor" opacity=".4" />
      <path d="M244 15l4-4 4 4-4 4zM85 27l3-3 3 3-3 3z" stroke="none" fill="currentColor" />
      <path className="masthead-signal" d={track} pathLength="100" strokeWidth="2" strokeDasharray="6 .8 .6 92.6" />
      <path className="masthead-return" d="M0 11H280L286 17H331L339 9H388L405 26H420"
        pathLength="100" strokeDasharray=".6 1 3 95.4" />
    </g>
  </svg>;
}

/** The title owns a separate row. Only the host decides where to reserve its height. */
export function PlatformMasthead({ title, variant = "standard" }: {
  title: string;
  variant?: "standard" | "display";
}) {
  return <div className="platform-masthead" data-variant={variant}>
    <div className="platform-masthead-content">
      <Wing />
      <span className="platform-masthead-title" title={title}>{title}</span>
      <Wing />
    </div>
  </div>;
}
