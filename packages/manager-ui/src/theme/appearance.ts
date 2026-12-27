import { skinDefinition, type PlatformSkin } from "./skins";
export { platformSkins, techAccents, skinDefinition, DEFAULT_PLATFORM_ACCENT, type PlatformSkin } from "./skins";
import { type GlassProfile, glassVariables, readGlass, normalizeGlass } from "./skins/liquid-glass/profile";
export { type GlassProfile, normalizeGlass, glassNames, glassVariables, readGlass, glassBounds } from "./skins/liquid-glass/profile";
import { motionNames } from "../motion/motionTokens";

export const effectLevels = ["static", "light", "standard", "enhanced"] as const;
export type EffectLevel = typeof effectLevels[number];
export function effectLevel(input: unknown): EffectLevel {
  return effectLevels.find(level => input === level) ?? "standard";
}

export type PlatformThemeMode = "dark" | "light";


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

const hexColor = (value: unknown): value is string => typeof value === "string" && /^#[\da-f]{6}$/i.test(value);

export function platformThemeVariables(mode: PlatformThemeMode, accent?: string, skin: PlatformSkin = "standard", tint?: string | null, effects?: EffectLevel, glass?: GlassProfile) {
  const definition = skinDefinition(skin);
  const scheme = definition.fixedMode ?? mode;
  const dark = scheme === "dark";
  const color = hexColor(accent) ? accent : definition.defaultAccent;
  const p = definition.palette(scheme, color.toLowerCase());
  const recommended = color.toLowerCase() === definition.defaultAccent ? definition.recommended : undefined;
  const selected = recommended?.selected ?? mixColor(p.card, color, dark ? 0.16 : 0.1);
  const content = hexColor(tint) ? mixColor(p.background, tint, 0.1) : p.background;
  const surfaces = [selected, p.card, p.surface, p.elevated, p.muted, p.sidebar, p.background, content];
  if (definition.backdrop) surfaces.push(mixColor(p.card, "#ffffff", 0.14));
  const readable = (ink: string, minimum = 4.5) =>
    surfaces.reduce((result, bg) => readableColor(result, bg, minimum), ink);
  const primaryText = readable(color);
  const primary = recommended?.fill ?? readableColor(color, "#ffffff");
  const primaryHover = recommended?.hover ?? readableColor(mixColor(primary, "#ffffff", 0.12), "#ffffff");
  return {
    ...(definition.glass && glassVariables(glass)),
    "--ui-effects": definition.effects ? effectLevel(effects) : "static",
    "--ui-skin": definition.id,
    "--background": p.background,
    "--foreground": p.foreground,
    "--card": p.card,
    "--primary": primaryText,
    "--primary-foreground": dark ? p.background : "#ffffff",
    "--primary-fill": primary,
    "--primary-fill-hover": primaryHover,
    "--primary-border": recommended?.outline ?? readable(color, 3),
    "--primary-fill-foreground": "#ffffff",
    "--muted": p.muted,
    "--muted-foreground": p.secondary,
    "--accent": selected,
    "--border": p.border,
    "--control-border": readable(p.controlBorder, 3),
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

type ResolvedTheme = ReturnType<typeof platformThemeVariables>;
export type PlatformThemeVariables = Omit<ResolvedTheme, "--ui-skin" | "--ui-effects"> & { "--ui-skin"?: string; "--ui-effects"?: EffectLevel };
const defaultPalettes = {
  dark: platformThemeVariables("dark"),
  light: platformThemeVariables("light"),
};
export const platformThemeVariableNames = Object.keys(defaultPalettes.light) as (keyof PlatformThemeVariables)[];

export function moduleThemeVariables(mode: PlatformThemeMode, supplied?: Record<string, string>, primary?: string): PlatformThemeVariables {
  // ASVS 2.2.1: only built-in skin and intensity IDs may cross the bridge.
  const definition = skinDefinition(supplied?.["--ui-skin"]);
  const values = { ...(definition.effects || hexColor(primary)
    ? platformThemeVariables(mode, definition.effects ? undefined : primary, definition.id, null, effectLevel(supplied?.["--ui-effects"]), definition.glass ? readGlass(supplied) : undefined)
    : defaultPalettes[mode]) };
  for (const key of platformThemeVariableNames) {
    if (key === "--ui-skin" || key === "--ui-effects") continue;
    const value = supplied?.[key];
    if (hexColor(value)) values[key] = value;
  }
  for (const key of motionNames) {
    const raw = supplied?.[key];
    if (raw && /^[0-9. ]{1,128}$/.test(raw)) Object.assign(values, { [key]: raw });
  }
  return values;
}

/** Shared preference validation. Storage and the current user's settings stay in each host. */
export type GlassPreferences = {
  glass?: GlassProfile;
  glassMode?: PlatformThemeMode | "system";
  glassEffects?: EffectLevel;
  glassAccent?: string;
};
export function glassPreferences(input: GlassPreferences): GlassPreferences {
  const mode = input.glassMode;
  return {
    ...(input.glass && typeof input.glass === "object" && { glass: normalizeGlass(input.glass) }),
    ...((mode === "system" || mode === "dark" || mode === "light") && { glassMode: mode }),
    ...(hexColor(input.glassAccent) && { glassAccent: input.glassAccent.toLowerCase() }),
    ...(input.glassEffects !== undefined && { glassEffects: effectLevel(input.glassEffects) }),
  };
}
