import type { GlobalToken } from "antd";
import { mixColor } from "./appearance";

export function chartTheme(token: GlobalToken & { managerSkin?: string }) {
  return {
    type: "dark",
    viewFill: "transparent",
    plotFill: "transparent",
    tooltip: {
      crosshairsStroke: token.colorPrimaryText,
      crosshairsStrokeOpacity: 0.65,
      crosshairsLineWidth: 1,
      css: {
        ".g2-tooltip": {
          background: token.colorBgElevated,
          border: "1px solid " + token.colorBorderSecondary,
          boxShadow: "inset 2px 0 " + token.colorPrimaryText,
        },
        ".g2-tooltip-title": { color: token.colorText },
        ".g2-tooltip-list-item-name-label": { color: token.colorTextSecondary },
        ".g2-tooltip-list-item-value": { color: token.colorText },
      },
    },
  };
}

// Use the same series IDs as the scale and legend. Custom non-hex colors pass through unchanged.
export function gradientFill(colors: ReadonlyMap<string, string>, type: "column" | "area", background: string) {
  const fills = new Map<string, string>();
  for (const [id, color] of colors) {
    if (!/^#[\da-f]{6}$/i.test(color)) {
      fills.set(id, color);
      continue;
    }
    const top = mixColor(color, "#ffffff", 0.35);
    const base = mixColor(color, background, 0.65);
    fills.set(
      id,
      type === "column"
        ? `linear-gradient(180deg, ${top} 0%, ${color} 6%, ${base} 100%)`
        : `linear-gradient(180deg, ${color} 0%, ${background} 100%)`,
    );
  }
  return (datum: { curve: string }) => fills.get(datum.curve);
}
