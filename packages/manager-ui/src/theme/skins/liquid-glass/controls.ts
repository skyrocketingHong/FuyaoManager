import { theme, type ThemeConfig, type GlobalToken } from "antd";
import type { PlatformThemeVariables } from "../../appearance";
import { chartTheme, gradientFill } from "../../chart";

export function glassControls(v: PlatformThemeVariables, mode: "light" | "dark"): ThemeConfig {
  const algorithm = mode === "dark" ? theme.darkAlgorithm : theme.defaultAlgorithm;
  const field = { activeBorderColor: v["--primary"], hoverBorderColor: v["--primary-border"] };
  const selected = v["--accent"];
  return {
    algorithm: [
      algorithm,
      (seed, mapped) => ({
        ...(mapped ?? algorithm(seed)),
        managerSkin: "liquid-glass",
        managerGlass: true,
        colorPrimary: v["--primary-fill"],
        colorText: v["--foreground"],
        colorTextSecondary: v["--muted-foreground"],
        colorLink: v["--primary"],
        colorSuccess: v["--good"],
        colorError: v["--danger"],
        colorWarning: v["--warning"],
      }),
    ],
    token: { borderRadius: 12, borderRadiusSM: 7, borderRadiusLG: 18 },
    components: {
      Card: { headerBg: "transparent" },
      Layout: {
        bodyBg: "transparent",
        headerBg: "transparent",
        siderBg: "transparent",
        lightSiderBg: "transparent",
      },
      Menu: {
        itemBg: "transparent",
        subMenuItemBg: "transparent",
        itemSelectedBg: selected,
        itemSelectedColor: v["--primary"],
      },
      Input: field,
      InputNumber: field,
      DatePicker: field,
      Select: { optionSelectedBg: selected },
      Table: {
        headerBg: v["--surface-high"],
        rowSelectedBg: selected,
        rowHoverBg: v["--muted"],
        headerColor: v["--foreground"],
      },
      Segmented: { itemSelectedBg: v["--card"], trackBg: v["--muted"] },
      Skeleton: { gradientFromColor: v["--muted"], gradientToColor: v["--surface-high"] },
      Progress: { defaultColor: v["--primary-fill"], remainingColor: v["--border"] },
      Switch: { handleShadow: "0 1px 5px #00163340, inset 0 1px 1px #fff" },
      Button: { primaryShadow: "inset 0 1px #ffffff73, 0 3px 9px #00286021" },
    },
  };
}

export const glassChart = {
  series: (primary: string) =>
    Array.from(new Set([primary, "#009b93", "#8064d8", "#d97238", "#c65286", "#478bc7", "#729448"])),
  theme(token: GlobalToken) {
    const chart = chartTheme(token);
    chart.type = token.colorText === "#f6faff" ? "dark" : "light";
    chart.tooltip.css[".g2-tooltip"].boxShadow = "0 8px 30px #00173324, inset 0 1px #ffffff70";
    return chart;
  },
  enter: {
    line: { type: "pathIn", duration: 340, easing: "ease-out" },
    column: { type: "growInY", duration: 290, easing: "ease-out" },
    area: { type: "waveIn", duration: 400, easing: "ease-out" },
  },
  fill: gradientFill,
  marks: (token: GlobalToken) => ({
    column: { radiusTopLeft: 7, radiusTopRight: 7 },
    area: { fillOpacity: 0.38 },
    line: { shadowColor: token.colorPrimaryText, shadowBlur: 2 },
    point: { lineWidth: 2, stroke: token.colorBgElevated, shadowBlur: 3, shadowColor: token.colorPrimaryText },
  }),
};
