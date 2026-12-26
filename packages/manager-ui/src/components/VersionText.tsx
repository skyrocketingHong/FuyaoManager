import { useContext, type HTMLAttributes } from "react";
import { VersionCapsuleContext } from "../operationbar/versionCapsule";

export function VersionText({ className = "", children, ...props }: HTMLAttributes<HTMLElement>) {
  const capsule = useContext(VersionCapsuleContext);
  const parts = capsule && typeof children === "string" && /^(\d+)(?:\.(.+))?$/.exec(children);
  return <span {...props} className={`version-text ${className}`.trim()}>
    {parts ? <>
      <span className="version-major">{parts[1]}</span>
      {parts[2] && <><span hidden>.</span><span className="version-rest">{parts[2]}</span></>}
    </> : children ?? "—"}
  </span>;
}
