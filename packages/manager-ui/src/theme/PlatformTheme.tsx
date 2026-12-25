import { observeEntrances } from "../motion/entrances";
import { useEffect, useLayoutEffect, useMemo, type ReactNode } from "react";
import { ConfigProvider, theme, type ConfigProviderProps, type ThemeConfig } from "antd";
import { useSelectHints } from "../components/selectHints";
import { observeOverflowText } from "../components/textOverflow";
import "../styles/overflow-text.css";
import zhCN from "antd/locale/zh_CN";
import { mixColor, type PlatformThemeMode, type PlatformThemeVariables } from "./appearance";

const fontFamily = "'PingFang SC', 'Microsoft YaHei', sans-serif";
let measure: CanvasRenderingContext2D | null | undefined;
const widths = new Map<string, number>();

function textWidth(label: string) {
  const cached = widths.get(label);
  if (cached !== undefined) return cached;
  if (measure === undefined && typeof document !== "undefined") {
    measure = document.createElement("canvas").getContext("2d");
    if (measure) measure.font = "14px " + fontFamily;
  }
  if (!measure) return Array.from(label).length * 14;
  const width = measure.measureText(label).width;
  if (widths.size >= 1024) widths.clear();
  widths.set(label, width);
  return width;
}

// 只量选项的文字。触发器由布局定宽，菜单另留两侧内边距和多选勾号。
export const selectConfig: ConfigProviderProps["select"] = {
  classNames: { root: "platform-select", popup: { root: "platform-select-popup" } },
  styles: ({ props }) => {
    if (!props.options?.length || typeof props.popupMatchSelectWidth === "number") return {};
    let shortest = Infinity, longest = 0;
    const visit = (options: NonNullable<typeof props.options>) => {
      for (const option of options) {
        if (Array.isArray(option.options)) { visit(option.options); continue; }
        const text = option.label ?? option.value;
        if (typeof text !== "string" && typeof text !== "number") continue;
        const width = textWidth(String(text));
        if (!width) continue;
        shortest = Math.min(shortest, width);
        longest = Math.max(longest, width);
      }
    };
    visit(props.options);
    if (!longest) return {};
    const padding = props.mode ? 56 : 32;
    return { popup: { root: {
      "--select-longest": Math.ceil(longest) + padding + "px",
      "--select-average": Math.ceil((shortest + longest) / 2) + padding + "px",
      maxWidth: "calc(100dvw - 24px)",
    } } };
  },
};

function themeConfig(mode: PlatformThemeMode, v: PlatformThemeVariables, cssVar: boolean): ThemeConfig {
  const primary = v["--primary-fill"], selected = v["--accent"], text = v["--primary"];
  return {
    algorithm: mode === "dark" ? theme.darkAlgorithm : theme.defaultAlgorithm,
    cssVar: cssVar ? {} : undefined,
    token: {
      colorPrimary: primary,
      colorPrimaryHover: v["--primary-fill-hover"],
      colorPrimaryActive: mixColor(primary, "#000000", 0.18),
      colorPrimaryText: text,
      colorPrimaryTextHover: text,
      colorPrimaryTextActive: text,
      colorPrimaryBg: selected,
      colorPrimaryBgHover: selected,
      colorPrimaryBorder: v["--primary-border"],
      colorPrimaryBorderHover: text,
      colorLink: text,
      colorLinkHover: text,
      colorLinkActive: text,
      colorBgBase: v["--background"],
      colorBgLayout: v["--background"],
      colorBgContainer: v["--card"],
      colorBgElevated: v["--surface-elevated"],
      colorText: v["--foreground"],
      colorTextHeading: v["--foreground"],
      colorTextSecondary: v["--muted-foreground"],
      colorTextTertiary: v["--muted-foreground"],
      colorTextDescription: v["--muted-foreground"],
      colorTextPlaceholder: v["--muted-foreground"],
      colorTextDisabled: v["--muted-foreground"],
      colorBgContainerDisabled: v["--muted"],
      colorBorder: v["--control-border"],
      colorBorderSecondary: v["--border"],
      colorSuccess: v["--good"],
      colorWarning: v["--warning"],
      colorError: v["--danger"],
      colorSuccessText: v["--good"],
      colorWarningText: v["--warning"],
      colorErrorText: v["--danger"],
      colorInfo: v["--status-info"],
      colorInfoText: v["--status-info"],
      /* 圆角三档与平台 Panel 对齐：标签/提示 4、控件 8、卡片与弹层 12 */
      borderRadius: 8,
      borderRadiusSM: 4,
      borderRadiusLG: 12,
      fontFamily,
    },
    components: {
      Layout: { bodyBg: v["--background"], headerBg: v["--card"], siderBg: v["--sidebar-bg"], lightSiderBg: v["--sidebar-bg"] },
      Menu: { itemBg: v["--sidebar-bg"], subMenuItemBg: v["--sidebar-bg"], itemSelectedBg: selected, itemSelectedColor: text, itemHoverBg: v["--muted"] },
      Card: { headerBg: v["--card"] },
      Segmented: { trackBg: v["--muted"], itemSelectedBg: selected, itemSelectedColor: text },
      Table: { headerBg: v["--surface-high"], borderColor: v["--border"] },
      Button: { primaryColor: v["--primary-fill-foreground"], primaryShadow: "none" },
    },
  };
}

export function PlatformTheme({ mode, variables, cssVar = false, scrollOverflowText = false, locale = zhCN, modal, reducedMotion = false, extraVariables, children }: {
  mode: PlatformThemeMode;
  variables: PlatformThemeVariables;
  cssVar?: boolean;
  scrollOverflowText?: boolean;
  locale?: ConfigProviderProps["locale"];
  modal?: ConfigProviderProps["modal"];
  reducedMotion?: boolean;
  extraVariables?: Record<string, string>;
  children: ReactNode;
}) {
  useEffect(() => observeOverflowText(document.body, !scrollOverflowText), [scrollOverflowText]);
  const config = useMemo(() => { const base = themeConfig(mode, variables, cssVar); return reducedMotion ? { ...base, token: { ...base.token, motion: false } } : base; }, [mode, variables, cssVar, reducedMotion]);
  useLayoutEffect(observeEntrances, []);
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", mode === "dark");
    root.style.colorScheme = mode;
    for (const [name, value] of Object.entries({ ...variables, ...extraVariables })) {
      if (root.style.getPropertyValue(name) !== value) root.style.setProperty(name, value);
    }
  }, [mode, variables, extraVariables]);
  return <ConfigProvider select={selectConfig} locale={locale} theme={config} modal={modal}>{children}{useSelectHints()}</ConfigProvider>;
}
