import type { ReactNode } from "react";

/** Whether a node renders content. Empty values take no slot in metadata lines. */
export function present(node: ReactNode) {
  return !(node === null || node === undefined || node === false || node === "");
}

/** Keeps the source index of each present node so sibling keys stay stable when one appears or clears. */
export function presentNodes(nodes: ReadonlyArray<ReactNode>) {
  return nodes.flatMap((node, index) => present(node) ? [[node, index] as const] : []);
}
