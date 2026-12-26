import type { GlobalToken } from "antd";
import { navy } from "./palette";

export function techSeries(primary: string) {
  // Replace the closest series so the active accent never duplicates another curve.
  const distance = (color: string) => [1, 3, 5].reduce((sum, i) => sum +
    (parseInt(color.slice(i, i + 2), 16) - parseInt(primary.slice(i, i + 2), 16)) ** 2, 0);
  const closest = navy.series.reduce((a, b) => distance(a) < distance(b) ? a : b);
  return [primary, ...navy.series.filter(color => color !== closest)];
}

export function techChart(token: GlobalToken & { managerSkin?: string }) {
  if (token.managerSkin !== "navy-tech") return;
  return {
    type: "dark", viewFill: "transparent", plotFill: "transparent",
    tooltip: { css: {
      ".g2-tooltip": { background: token.colorBgElevated, border: "1px solid " + token.colorBorderSecondary },
      ".g2-tooltip-title": { color: token.colorText },
      ".g2-tooltip-list-item-name-label": { color: token.colorTextSecondary },
      ".g2-tooltip-list-item-value": { color: token.colorText },
    } },
  };
}

export const techChartEnter = {
  line: { type: "pathIn", duration: 420, easing: "ease-out" },
  column: { type: "growInY", duration: 320, easing: "ease-out" },
  area: { type: "waveIn", duration: 420, easing: "ease-out" },
} as const;
