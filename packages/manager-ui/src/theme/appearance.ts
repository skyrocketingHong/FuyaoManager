import { motionNames } from "../motion/motionTokens";

export type PlatformThemeMode = "dark" | "light";
export const DEFAULT_PLATFORM_ACCENT = "#1677ff";

function channels(hex: string): number[] {
  return [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16));
}

export function mixColor(color: string, target: string, amount: number): string {
  const other = channels(target);
  return (
    "#" +
    channels(color)
      .map((channel, i) =>
        Math.round(channel + (other[i] - channel) * amount)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}

export function contrastRatio(first: string, second: string): number {
  const luminance = (hex: string) =>
    channels(hex)
      .map((channel) => {
        const c = channel / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      })
      .reduce((sum, channel, i) => sum + channel * [0.2126, 0.7152, 0.0722][i], 0);
  const a = luminance(first),
    b = luminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

// 自定义颜色可能接近黑或白，按实际底色调整明度，保留用户选择的色相。
export function readableColor(color: string, background: string, minimum = 4.5): string {
  const target =
    contrastRatio("#ffffff", background) > contrastRatio("#000000", background)
      ? "#ffffff"
      : "#000000";
  for (let step = 0; step <= 100; step++) {
    const candidate = mixColor(color, target, step / 100);
    if (contrastRatio(candidate, background) >= minimum) return candidate;
  }
  return target;
}

const palettes = {
  dark: {
    background: "#10151d",
    foreground: "#e7edf5",
    card: "#181f2a",
    elevated: "#202938",
    muted: "#253143",
    secondary: "#a9b8cc",
    border: "#344155",
    controlBorder: "#71849e",
    sidebar: "#141b25",
    canvas: "#141c27",
    grid: "#29374a",
    surface: "#202938",
    stage: "#0b1017",
    good: "#7bd4a7",
    warning: "#e9bd73",
    danger: "#ff9ca4",
    info: "#80b3ff",
  },
  light: {
    background: "#f2f5fa",
    foreground: "#1e293b",
    card: "#ffffff",
    elevated: "#ffffff",
    muted: "#e9eef5",
    secondary: "#526176",
    border: "#d8e1ee",
    controlBorder: "#7b8a9e",
    sidebar: "#f9fbff",
    canvas: "#edf2f8",
    grid: "#d8e2ee",
    surface: "#f6f8fc",
    stage: "#e2e8f0",
    good: "#237b4b",
    warning: "#946200",
    danger: "#c63742",
    /* 信息状态色需在 6% 混合底上保持 ≥4.5:1 对比度，比强调色更深一档 */
    info: "#1668dc",
  },
};

export function platformThemeVariables(mode: PlatformThemeMode, accent = DEFAULT_PLATFORM_ACCENT) {
  const p = palettes[mode];
  const selected = mixColor(p.card, accent, mode === "dark" ? 0.16 : 0.1);
  const primaryText = [selected, p.card, p.surface, p.muted, p.sidebar].reduce(
    (color, background) => readableColor(color, background),
    accent,
  );
  const primary = readableColor(accent, "#ffffff");
  const primaryHover = readableColor(mixColor(primary, "#ffffff", 0.12), "#ffffff");
  return {
    "--background": p.background,
    "--foreground": p.foreground,
    "--card": p.card,
    "--primary": primaryText,
    "--primary-foreground": mode === "dark" ? "#10151d" : "#ffffff",
    "--primary-fill": primary,
    "--primary-fill-hover": primaryHover,
    "--primary-border": readableColor(accent, p.card, 3),
    "--primary-fill-foreground": "#ffffff",
    "--muted": p.muted,
    "--muted-foreground": p.secondary,
    "--accent": selected,
    "--border": p.border,
    "--control-border": p.controlBorder,
    "--sidebar-bg": p.sidebar,
    "--canvas": p.canvas,
    "--grid": p.grid,
    "--surface-high": p.surface,
    "--surface-elevated": p.elevated,
    "--stage-bg": p.stage,
    "--good": p.good,
    "--warning": p.warning,
    "--danger": p.danger,
    "--warn": p.warning,
    "--bad": p.danger,
    "--status-success": p.good,
    "--status-warning": p.warning,
    "--status-danger": p.danger,
    "--status-info": p.info,
    "--status-neutral": p.secondary,
  };
}

export type PlatformThemeVariables = ReturnType<typeof platformThemeVariables>;
const defaultPalettes = {
  dark: platformThemeVariables("dark"),
  light: platformThemeVariables("light"),
};
export const platformThemeVariableNames = Object.keys(defaultPalettes.light) as (keyof PlatformThemeVariables)[];

export function moduleThemeVariables(mode: PlatformThemeMode, supplied?: Record<string, string>, primary?: string): PlatformThemeVariables {
  const hexColor = (value: string | undefined) => typeof value === "string" && /^#[\da-f]{6}$/i.test(value);
  const values = { ...(hexColor(primary) ? platformThemeVariables(mode, primary) : defaultPalettes[mode]) };
  for (const key of platformThemeVariableNames) {
    const value = supplied?.[key];
    if (value && hexColor(value)) values[key] = value;
  }
  for (const key of motionNames) {
    const raw = supplied?.[key];
    if (raw && /^[0-9. ]{1,128}$/.test(raw)) Object.assign(values, { [key]: raw });
  }
  return values;
}
