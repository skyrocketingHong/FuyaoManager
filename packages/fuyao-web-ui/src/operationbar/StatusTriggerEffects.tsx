import { useId, type CSSProperties } from "react";
import type { StatusTone } from "../components/StatusTag";
import "./statusPopover.css";

export type StatusCapsuleEffect = { kind: "pulse-ring" | "border-beam"; color: string };

export function StatusTriggerEffects({ effect, progress, tone }: {
  effect?: StatusCapsuleEffect;
  progress?: number;
  tone?: StatusTone;
}) {
  const maskId = useId();
  if (!effect && progress === undefined) return null;
  const clampedProgress = progress === undefined ? undefined : Math.max(0, Math.min(100, progress));
  const style: CSSProperties = {
    ...(effect ? { "--capsule-effect-color": effect.color } : undefined),
    ...(clampedProgress !== undefined ? { "--progress-pct": `${clampedProgress}%` } : undefined),
  } as CSSProperties;
  return <div className="status-trigger-effects" aria-hidden="true" style={style}
    data-effect-kind={effect?.kind} data-progress-tone={tone}
    data-progress-full={clampedProgress === 100 ? "" : undefined}>
    {clampedProgress !== undefined && <>
      <svg className="status-trigger-progress" focusable="false"
        data-empty={clampedProgress <= 0 ? "" : undefined}>
        <defs>
          <mask id={maskId} maskUnits="objectBoundingBox" x="-0.2" y="-0.5" width="1.4" height="2">
            <rect className="status-trigger-progress-mask" width="100%" height="100%" rx={14}
              pathLength={100} strokeDashoffset={100 - clampedProgress} />
          </mask>
        </defs>
        <rect className="status-trigger-progress-track" width="100%" height="100%" rx={14} />
        <rect className="status-trigger-progress-glow" width="100%" height="100%" rx={14}
          pathLength={100} strokeDashoffset={100 - clampedProgress} />
        <rect className="status-trigger-progress-fill" width="100%" height="100%" rx={14}
          pathLength={100} strokeDashoffset={100 - clampedProgress} />
      </svg>
      {clampedProgress > 0 && <span className="status-trigger-progress-chase">
        <span className="status-trigger-progress-chase-scope"
          style={clampedProgress < 100 ? { mask: `url(#${maskId})`, WebkitMask: `url(#${maskId})` } : undefined}>
          <span className="status-trigger-progress-chase-ring">
            <span className="status-trigger-progress-chase-tail" />
          </span>
        </span>
        <span className="status-trigger-progress-chase-head" />
      </span>}
    </>}
    {effect?.kind === "pulse-ring" && <span className="status-trigger-pulse" />}
    {effect?.kind === "border-beam" && <span className="status-trigger-beam">
      <span className="status-trigger-beam-ring">
        <span className="status-trigger-beam-tail status-trigger-beam-tail--primary" />
        <span className="status-trigger-beam-tail status-trigger-beam-tail--secondary" />
      </span>
      <span className="status-trigger-beam-head status-trigger-beam-head--primary" />
      <span className="status-trigger-beam-head status-trigger-beam-head--secondary" />
    </span>}
  </div>;
}
