import { theme, type ThemeConfig } from "antd";
import type { PlatformThemeVariables } from "../../appearance";

export function techControls(v: PlatformThemeVariables): ThemeConfig {
  const field = { hoverBorderColor: v["--primary-border"], activeBorderColor: v["--primary"] };
  const accent = v["--primary"];
  const edge = v["--border"];
  return {
    // Preserve explicit foregrounds after Ant's seed-to-dark palette transform.
    algorithm: [theme.darkAlgorithm, (seed, mapped) => ({
      ...(mapped ?? theme.darkAlgorithm(seed)), managerSkin: "navy-tech",
      colorPrimary: v["--primary-fill"], colorLink: v["--primary"], colorInfo: v["--status-info"],
      colorSuccess: v["--good"], colorError: v["--danger"], colorWarning: v["--warning"],
    })],
    components: {
      Input: field, InputNumber: field, Select: field, DatePicker: field,
      Segmented: { trackBg: v["--canvas"], itemSelectedBg: v["--accent"], itemSelectedColor: accent },
      Tabs: { inkBarColor: accent, itemSelectedColor: accent, itemHoverColor: accent },
      Switch: { colorPrimary: v["--primary-fill"], colorPrimaryHover: v["--primary-fill-hover"] },
      Progress: { defaultColor: accent, remainingColor: v["--canvas"] },
      Table: { headerColor: v["--foreground"], headerSplitColor: edge, rowHoverBg: v["--surface-high"], rowSelectedBg: v["--accent"], rowSelectedHoverBg: v["--muted"] },
      Button: { primaryShadow: "inset 0 0 0 1px " + v["--primary-border"] },
    },
  };
}
