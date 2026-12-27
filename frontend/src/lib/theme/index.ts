import { glassPreferences, type GlassPreferences, skinDefinition, effectLevel, type EffectLevel, type PlatformSkin } from 'manager-ui/theme';
export type ThemeMode = 'light' | 'dark' | 'system';
export interface AppearancePreferences extends GlassPreferences {
	mode: ThemeMode;
	skin?: PlatformSkin;
	businessMode?: ThemeMode;
	skinAccent?: string;
	effects?: EffectLevel;
	accent: string;
	/** Personal tint mixed into the content surface; null follows the theme. */
	contentBackground: string | null;
	opacity: number;
	sidebarHoverExpand: boolean;
}
export interface ThemeState extends AppearancePreferences {
	dark: boolean;
}
export const appearanceStorageKey = 'fuyao-manager-appearance:v1';
export const defaultAppearance: AppearancePreferences = {
	mode: 'system',
	accent: '#1677ff',
	contentBackground: null,
	opacity: 60,
	sidebarHoverExpand: false
};
export const accentPresets = [
	{ name: 'blue', color: '#1677ff' },
	{ name: 'indigo', color: '#2f54eb' },
	{ name: 'purple', color: '#722ed1' },
	{ name: 'magenta', color: '#a02eb3' },
	{ name: 'rose', color: '#c43d78' },
	{ name: 'red', color: '#d4380d' },
	{ name: 'orange', color: '#d46b08' },
	{ name: 'gold', color: '#ad8b00' },
	{ name: 'green', color: '#389e0d' },
	{ name: 'emerald', color: '#16856b' },
	{ name: 'cyan', color: '#08979c' },
	{ name: 'graphite', color: '#64748b' }
] as const;

function normalizePercentage(value: unknown): number | undefined {
	if (typeof value === 'number' && Number.isFinite(value)) {
		return Math.round(Math.min(100, Math.max(0, value)));
	}
}

function validMode(value: unknown): ThemeMode | undefined {
	return value === 'light' || value === 'dark' || value === 'system' ? value : undefined;
}

export function normalizeAppearance(value: unknown): AppearancePreferences {
	const input = value && typeof value === 'object'
		? (value as Partial<AppearancePreferences> & { transparency?: unknown })
		: {};
	// The former setting stored the complement of opacity, up to 70%.
	const legacyTransparency = normalizePercentage(input.transparency);
	const businessMode = validMode(input.businessMode) ?? validMode(input.mode) ?? defaultAppearance.mode;
	const { fixedMode, glass } = skinDefinition(input.skin);
	const optical = glassPreferences(input);
	return {
		...(input.effects !== undefined && { effects: effectLevel(input.effects) }),
		...optical,
		...((fixedMode || glass) && { skin: input.skin, businessMode }),
		...(typeof input.skinAccent === 'string' && /^#[\da-f]{6}$/i.test(input.skinAccent) && { skinAccent: input.skinAccent.toLowerCase() }),
		mode: fixedMode ?? (glass ? optical.glassMode ?? businessMode : businessMode),
		accent:
			typeof input.accent === 'string' && /^#[\da-f]{6}$/i.test(input.accent)
				? input.accent.toLowerCase()
				: defaultAppearance.accent,
		contentBackground:
			typeof input.contentBackground === 'string' && /^#[\da-f]{6}$/i.test(input.contentBackground)
				? input.contentBackground.toLowerCase()
				: null,
		opacity: normalizePercentage(input.opacity) ?? (
			legacyTransparency === undefined ? defaultAppearance.opacity : 100 - Math.min(70, legacyTransparency)
		),
		sidebarHoverExpand: input.sidebarHoverExpand === true
	};
}
function readPreferences(): AppearancePreferences {
	try {
		const saved = localStorage.getItem(appearanceStorageKey);
		if (saved !== null) return normalizeAppearance(JSON.parse(saved));
		const legacy = localStorage.getItem('fuyao-admin-theme');
		if (legacy === 'dark' || legacy === 'light') return { ...defaultAppearance, mode: legacy };
	} catch {
		/* Storage can be disabled by browser policy. */
	}
	return { ...defaultAppearance };
}
function systemDark(): boolean {
	return (
		typeof window !== 'undefined' &&
		typeof window.matchMedia === 'function' &&
		window.matchMedia('(prefers-color-scheme: dark)').matches
	);
}
function resolved(preferences: AppearancePreferences): ThemeState {
	return {
		...preferences,
		dark: preferences.mode === 'system' ? systemDark() : preferences.mode === 'dark'
	};
}
let state = resolved(readPreferences());
const listeners = new Set<() => void>();
let dispose: (() => void) | undefined;
function emit() {
	for (const listener of listeners) listener();
}
export function subscribeTheme(listener: () => void): () => void {
	listeners.add(listener);
	return () => listeners.delete(listener);
}
export function themeSnapshot(): ThemeState {
	return state;
}
export function initTheme(): () => void {
	dispose?.();
	state = resolved(readPreferences());
	const media = window.matchMedia('(prefers-color-scheme: dark)');
	const onSystem = () => {
		if (state.mode === 'system') {
			state = resolved(state);
			emit();
		}
	};
	const onStorage = (event: StorageEvent) => {
		if (event.key === appearanceStorageKey || event.key === null) {
			state = resolved(readPreferences());
			emit();
		}
	};
	media.addEventListener('change', onSystem);
	window.addEventListener('storage', onStorage);
	const stop = () => {
		media.removeEventListener('change', onSystem);
		window.removeEventListener('storage', onStorage);
	};
	dispose = stop;
	emit();
	return stop;
}
export function setAppearance(patch: Partial<AppearancePreferences>): void {
	const editingGlass = skinDefinition(patch.skin ?? state.skin).glass;
	const next = normalizeAppearance({
		...state, ...patch,
		...(editingGlass && !Object.hasOwn(patch, "glassMode") && patch.mode && { glassMode: patch.mode })
	});
	try {
		localStorage.setItem(appearanceStorageKey, JSON.stringify(next));
	} catch (error) {
		// A failed explicit save stays in the editor. Ordinary quick changes
		// can still take effect in memory when storage is unavailable.
		if (patch.glass) throw error;
	}
	state = resolved(next);
	emit();
}
export function resetAppearance(): void {
	setAppearance({ ...defaultAppearance, glass: undefined, glassAccent: undefined, glassEffects: undefined, glassMode: undefined, skin: undefined, skinAccent: undefined, effects: undefined, businessMode: undefined });
}
export function toggleTheme(): void {
	if (!skinDefinition(state.skin).fixedMode) setAppearance({ mode: state.dark ? 'light' : 'dark' });
}
