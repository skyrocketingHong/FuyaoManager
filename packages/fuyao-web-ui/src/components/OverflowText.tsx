import { TableText } from "./TableText";
import type { ComponentProps } from "react";
type OverflowTextProps = Omit<ComponentProps<"span">, "children"> & { children: string | number };

export function OverflowText({ children, className = "", title, ...props }: OverflowTextProps) {
  return (
    <span
      {...props}
      className={`overflow-text ${className}`}
      title={title !== String(children) ? title : undefined}
    >
      <TableText kind="identifier">{children}</TableText>
    </span>
  );
}
