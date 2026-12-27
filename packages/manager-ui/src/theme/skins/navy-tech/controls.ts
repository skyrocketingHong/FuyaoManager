import type { ControlFamily } from "../../families";
import { theme, type ThemeConfig } from "antd";
import type { PlatformThemeVariables } from "../../appearance";

export function techControls(v: PlatformThemeVariables): ThemeConfig {
  const field = { hoverBorderColor: v["--primary-border"], activeBorderColor: v["--primary"] };
  const accent = v["--primary"];
  const edge = v["--border"];
  const selected = v["--accent"], high = v["--surface-high"], canvas = v["--canvas"];
  const fill = v["--primary-fill"], hover = v["--primary-fill-hover"], border = v["--primary-border"];
  const choice = { colorPrimary: fill, colorPrimaryHover: hover, colorPrimaryBorder: border };
  const overlay = { colorBgElevated: v["--surface-elevated"], colorBorderSecondary: edge };
  const families = {
    Input: {
      Input: { ...field, activeBg: canvas, addonBg: high },
      InputNumber: { ...field, activeBg: canvas, handleBg: high, handleHoverColor: accent, handleBorderColor: edge },
      Checkbox: choice,
      Radio: { ...choice, buttonBg: canvas, buttonCheckedBg: selected, buttonSolidCheckedBg: fill, buttonSolidCheckedHoverBg: hover },
      Slider: {
        railBg: "var(--instrument-track)", railHoverBg: "var(--instrument-hover)",
        trackBg: accent, trackHoverBg: border, dotActiveBorderColor: accent,
        handleColor: accent, handleActiveColor: border, colorPrimaryBorderHover: border,
        trackBgDisabled: "var(--instrument-disabled)", handleColorDisabled: "var(--instrument-handle)",
      },
      Select: { ...field, optionSelectedBg: selected, optionSelectedColor: accent, optionActiveBg: high,
        multipleItemBg: selected, multipleItemBorderColor: edge },
      DatePicker: { ...field, cellActiveWithRangeBg: selected, cellHoverWithRangeBg: high, cellHoverBg: high,
        cellRangeBorderColor: border, multipleItemBg: selected },
      Calendar: { fullBg: v["--card"], fullPanelBg: canvas, itemActiveBg: selected },
      ColorPicker: overlay,
      Upload: { actionsColor: accent },
      Form: { labelColor: v["--foreground"], labelRequiredMarkColor: v["--danger"] },
      Switch: { colorPrimary: v["--primary-fill"], colorPrimaryHover: v["--primary-fill-hover"] },
    },
    Navigation: {
      Pagination: { itemActiveBg: selected, itemActiveColor: accent, itemActiveColorHover: accent, itemBg: canvas },
      Breadcrumb: { lastItemColor: v["--foreground"], linkHoverColor: accent },
      Steps: { ...choice, navArrowColor: border },
      Segmented: { trackBg: v["--canvas"], itemSelectedBg: v["--accent"], itemSelectedColor: accent },
      Tabs: { inkBarColor: accent, itemSelectedColor: accent, itemHoverColor: accent },
    },
    Data: {
      Timeline: { dotBg: canvas, tailColor: edge },
      Descriptions: { labelBg: high, labelColor: v["--muted-foreground"], contentColor: v["--foreground"] },
      Table: { headerColor: v["--foreground"], headerSplitColor: edge, rowHoverBg: v["--surface-high"], rowSelectedBg: v["--accent"], rowSelectedHoverBg: v["--muted"] },
    },
    Surface: {
      Collapse: { headerBg: high, contentBg: v["--card"] },
    },
    Overlay: {
      Drawer: overlay, Modal: overlay, Dropdown: overlay, Popover: overlay, Popconfirm: overlay,
      Tooltip: { colorBgSpotlight: high, colorTextLightSolid: v["--foreground"] },
    },
    Feedback: {
      Message: { contentBg: v["--surface-elevated"] }, Notification: overlay,
      Skeleton: { gradientFromColor: canvas, gradientToColor: v["--muted"] },
      Spin: { colorPrimary: accent }, Empty: { colorTextDescription: v["--muted-foreground"] },
    },
    Instrument: {
      Progress: { defaultColor: accent, remainingColor: v["--canvas"] },
    },
    Action: {
      Button: { primaryShadow: "inset 0 0 0 1px " + v["--primary-border"] },
    },
  } satisfies Partial<Record<ControlFamily, ThemeConfig["components"]>>;
  return {
    // Preserve explicit foregrounds after Ant's seed-to-dark palette transform.
    algorithm: [theme.darkAlgorithm, (seed, mapped) => ({
      ...(mapped ?? theme.darkAlgorithm(seed)), managerSkin: "navy-tech",
      colorPrimary: v["--primary-fill"], colorLink: v["--primary"], colorInfo: v["--status-info"],
      colorSuccess: v["--good"], colorError: v["--danger"], colorWarning: v["--warning"],
    })],
    components: Object.assign({}, ...Object.values(families)),
  };
}
