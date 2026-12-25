import type { ComponentPropsWithoutRef, ReactNode } from "react";
import "../styles/content-surface.css";

type ContentSurfaceProps = ComponentPropsWithoutRef<"div"> & { background?: ReactNode };

export function ContentSurface({ background, className, children, ...props }: ContentSurfaceProps) {
  return (
    <div {...props} className={className ? `content-surface ${className}` : "content-surface"}>
      {background != null && <div className="content-surface-background">{background}</div>}
      {children}
    </div>
  );
}
