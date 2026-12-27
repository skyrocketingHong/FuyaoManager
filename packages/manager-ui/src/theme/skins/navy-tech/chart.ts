import type { GlobalToken } from "antd";
export { chartTheme as techChart, gradientFill as techFill } from "../../chart";
import { navy } from "./palette";

export function techSeries(primary: string) {
  // Replace the closest series so the active accent never duplicates another curve.
  const distance = (color: string) => [1, 3, 5].reduce((sum, i) => sum +
    (parseInt(color.slice(i, i + 2), 16) - parseInt(primary.slice(i, i + 2), 16)) ** 2, 0);
  const closest = navy.series.reduce((a, b) => distance(a) < distance(b) ? a : b);
  return [primary, ...navy.series.filter(color => color !== closest)];
}

export const techChartEnter = {
  line: { type: "pathIn", duration: 420, easing: "ease-out" },
  column: { type: "growInY", duration: 320, easing: "ease-out" },
  area: { type: "waveIn", duration: 420, easing: "ease-out" },
} as const;

export function chartMarks(token: GlobalToken) {
  return {
    column: { radiusTopLeft: 3, radiusTopRight: 3 },
    area: { fillOpacity: .45 },
    line: { shadowColor: token.colorPrimaryText, shadowBlur: 5 },
    point: { lineWidth: 1, stroke: token.colorBgContainer, shadowBlur: 4, shadowColor: token.colorPrimaryText },
  };
}
