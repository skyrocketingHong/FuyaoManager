import type { GlobalToken } from "antd";
import { mixColor } from "../../appearance";
import { navy } from "./palette";

export function techSeries(primary: string) {
  // Replace the closest series so the active accent never duplicates another curve.
  const distance = (color: string) => [1, 3, 5].reduce((sum, i) => sum +
    (parseInt(color.slice(i, i + 2), 16) - parseInt(primary.slice(i, i + 2), 16)) ** 2, 0);
  const closest = navy.series.reduce((a, b) => distance(a) < distance(b) ? a : b);
  return [primary, ...navy.series.filter(color => color !== closest)];
}

export function techChart(token: GlobalToken & { managerSkin?: string }) {
  return {
    type: "dark", viewFill: "transparent", plotFill: "transparent",
    tooltip: { crosshairsStroke: token.colorPrimaryText, crosshairsStrokeOpacity: .65, crosshairsLineWidth: 1,
      css: {
      ".g2-tooltip": { background: token.colorBgElevated, border: "1px solid " + token.colorBorderSecondary, boxShadow: "inset 2px 0 " + token.colorPrimaryText },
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

// Use the same series IDs as the scale and legend. Custom non-hex colors pass through unchanged.
export function techFill(colors: ReadonlyMap<string, string>, type: "column" | "area", background: string) {
  const fills = new Map<string, string>();
  for (const [id, color] of colors) {
    if (!/^#[\da-f]{6}$/i.test(color)) {
      fills.set(id, color);
      continue;
    }
    const top = mixColor(color, "#ffffff", .35);
    const base = mixColor(color, background, .65);
    fills.set(id, type === "column"
      ? `linear-gradient(180deg, ${top} 0%, ${color} 6%, ${base} 100%)`
      : `linear-gradient(180deg, ${color} 0%, ${background} 100%)`);
  }
  return (datum: { curve: string }) => fills.get(datum.curve);
}

export function chartMarks(token: GlobalToken) {
  return {
    column: { radiusTopLeft: 3, radiusTopRight: 3 },
    area: { fillOpacity: .45 },
    line: { shadowColor: token.colorPrimaryText, shadowBlur: 5 },
    point: { lineWidth: 1, stroke: token.colorBgContainer, shadowBlur: 4, shadowColor: token.colorPrimaryText },
  };
}
