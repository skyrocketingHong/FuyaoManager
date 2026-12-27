import {
	controlTheme, mixColor, platformThemeVariables, type GlassProfile, type EffectLevel, type PlatformSkin, type PlatformThemeMode
} from 'manager-ui/theme';

export { contrastRatio, mixColor, readableColor } from 'manager-ui/theme';

export function appearanceTheme(
	mode: PlatformThemeMode, accent?: string, contentBackground: string | null = null, skin?: PlatformSkin, effects?: EffectLevel, glass?: GlassProfile
) {
	const palette = platformThemeVariables(mode, accent, skin, contentBackground, effects, glass);
	const tint = contentBackground && /^#[\da-f]{6}$/i.test(contentBackground) ? contentBackground : null;
	const variables: Record<string, string> & typeof palette = {
		...palette,
		'--content-surface': tint ? mixColor(palette['--background'], tint, 0.1) : palette['--background'],
		'--surface': palette['--surface-high'],
		'--focus-ring': palette['--primary-border']
	};
	return { mode, variables, config: controlTheme(mode, palette, false) };
}
