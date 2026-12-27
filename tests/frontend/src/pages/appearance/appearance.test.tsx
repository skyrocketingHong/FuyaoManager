// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import AppearanceProvider from '../../../../../frontend/src/components/AppearanceProvider';
import AppearancePage from '../../../../../frontend/src/pages/appearance/AppearancePage';
import { setLocale } from '../../../../../frontend/src/lib/i18n/index';
import { defaultTimePreferences, resetTimePreferences, setTimePreferences, timeSnapshot } from '../../../../../frontend/src/lib/time/index';
import {
	accentPresets,
	appearanceStorageKey,
	defaultAppearance,
	initTheme,
	normalizeAppearance,
	setAppearance,
	themeSnapshot,
	toggleTheme
} from '../../../../../frontend/src/lib/theme/index';
import { appearanceTheme, contrastRatio, mixColor, readableColor } from '../../../../../frontend/src/lib/theme/appearance';

let stop: (() => void) | undefined;
let dark = false;
let onSystem: (() => void) | undefined;
beforeEach(() => {
	localStorage.clear();
	setLocale('en-US');
	dark = false;
	vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
		get matches() {
			return dark;
		},
		media: query,
		onchange: null,
		addEventListener: (_name: string, listener: EventListenerOrEventListenerObject) => {
			onSystem = listener as () => void;
		},
		removeEventListener: () => {
			onSystem = undefined;
		},
		addListener: () => {},
		removeListener: () => {},
		dispatchEvent: () => true
	}));
	stop = initTheme();
});
afterEach(() => {
	cleanup();
	resetTimePreferences();
	stop?.();
	vi.restoreAllMocks();
	localStorage.clear();
});

it('validates stored preferences and preserves legacy day/night choices', () => {
	expect(normalizeAppearance({ mode: 'other', accent: 'url(https://example.com)' })).toEqual(
		defaultAppearance
	);
	expect(normalizeAppearance({ mode: 'dark', accent: '#AABBCC' })).toEqual({
		...defaultAppearance,
		mode: 'dark',
		accent: '#aabbcc'
	});
	localStorage.setItem('fuyao-admin-theme', 'dark');
	stop = initTheme();
	expect(themeSnapshot().dark).toBe(true);
	setAppearance({ accent: '#16856b' });
	expect(JSON.parse(localStorage.getItem(appearanceStorageKey)!)).toEqual({
		...defaultAppearance,
		mode: 'dark',
		accent: '#16856b'
	});
	stop = initTheme();
	expect(themeSnapshot()).toEqual({ ...defaultAppearance, mode: 'dark', dark: true, accent: '#16856b' });
});

it('validates, persists and applies the personal content background', async () => {
	// Only a six-digit hex color is accepted; anything else follows the theme.
	expect(normalizeAppearance({ contentBackground: '#1C6E67' }).contentBackground).toBe('#1c6e67');
	expect(normalizeAppearance({ contentBackground: 'url(example)' }).contentBackground).toBeNull();
	expect(normalizeAppearance({ contentBackground: '#fff' }).contentBackground).toBeNull();
	const light = appearanceTheme('light').variables;
	expect(light['--content-surface']).toBe(light['--background']);
	const invalidTint = appearanceTheme('dark', '#1677ff', 'not-a-color').variables;
	expect(invalidTint['--content-surface']).toBe(invalidTint['--background']);
	const tinted = mixColor(light['--background'], '#1c6e67', 0.1);
	expect(appearanceTheme('light', '#1677ff', '#1C6E67').variables['--content-surface']).toBe(tinted);

	setAppearance({ contentBackground: '#1c6e67' });
	expect(JSON.parse(localStorage.getItem(appearanceStorageKey)!)).toEqual({
		...defaultAppearance,
		contentBackground: '#1c6e67'
	});
	stop = initTheme();
	expect(themeSnapshot().contentBackground).toBe('#1c6e67');

	render(
		<MemoryRouter>
			<AppearanceProvider>
				<AppearancePage />
			</AppearanceProvider>
		</MemoryRouter>
	);
	await waitFor(() =>
		expect(document.documentElement.style.getPropertyValue('--content-surface')).toBe(tinted)
	);
	expect(screen.getByRole('radiogroup', { name: 'Content background' })).toBeDefined();
	expect(screen.getByRole('button', { name: 'Choose a tint #1C6E67' })).toBeDefined();

	const follow = screen.getByRole('radio', { name: 'Follow theme' }) as HTMLInputElement;
	expect(follow.checked).toBe(false);
	fireEvent.click(follow);
	await waitFor(() => expect(themeSnapshot().contentBackground).toBeNull());
	expect(document.documentElement.style.getPropertyValue('--content-surface')).toBe(light['--background']);
	expect((screen.getByRole('radio', { name: 'Follow theme' }) as HTMLInputElement).checked).toBe(true);
	expect(screen.queryByRole('button', { name: /^Choose a tint/ })).toBeNull();

	fireEvent.click(screen.getByRole('radio', { name: 'Custom tint' }));
	await waitFor(() => expect(themeSnapshot().contentBackground).toBe(defaultAppearance.accent));
	expect(screen.getByRole('button', { name: 'Choose a tint #1677FF' })).toBeDefined();
});

it('normalizes opacity and migrates saved transparency to its equivalent opacity', () => {
	expect(normalizeAppearance({ opacity: '40' }).opacity).toBe(defaultAppearance.opacity);
	expect(normalizeAppearance({ opacity: Number.NaN }).opacity).toBe(defaultAppearance.opacity);
	expect(normalizeAppearance({ opacity: -12 }).opacity).toBe(0);
	expect(normalizeAppearance({ opacity: 120 }).opacity).toBe(100);
	expect(normalizeAppearance({ opacity: 0, transparency: 55 }).opacity).toBe(0);
	expect(normalizeAppearance({ transparency: 80 }).opacity).toBe(30);
	localStorage.setItem(appearanceStorageKey, JSON.stringify({ transparency: 55, mode: 'dark' }));
	stop = initTheme();
	expect(themeSnapshot()).toEqual({ ...defaultAppearance, mode: 'dark', dark: true, opacity: 45 });
	setAppearance({ accent: '#722ed1' });
	expect(JSON.parse(localStorage.getItem(appearanceStorageKey)!)).toEqual({
		...defaultAppearance,
		mode: 'dark',
		accent: '#722ed1',
		opacity: 45
	});
});

it('applies and persists the full slider range as opacity, and restores the default', () => {
	render(
		<MemoryRouter>
			<AppearanceProvider>
				<AppearancePage />
			</AppearanceProvider>
		</MemoryRouter>
	);
	const slider = screen.getByRole('slider', {
		name: 'Transparency',
		value: { now: 60, min: 0, max: 100, text: '60%' }
	});
	const rootStyle = document.documentElement.style;
	expect(rootStyle.getPropertyValue('--appearance-opacity')).toBe('60%');

	fireEvent.keyDown(slider, { key: 'End', keyCode: 35 });
	expect(slider.getAttribute('aria-valuetext')).toBe('100%');
	expect(JSON.parse(localStorage.getItem(appearanceStorageKey)!).opacity).toBe(100);
	expect(rootStyle.getPropertyValue('--appearance-opacity')).toBe('100%');

	fireEvent.keyDown(slider, { key: 'Home', keyCode: 36 });
	expect(slider.getAttribute('aria-valuetext')).toBe('0%');
	expect(rootStyle.getPropertyValue('--appearance-opacity')).toBe('0%');

	const reset = screen.getByRole('button', { name: 'Reset appearance and time' });
	expect((reset as HTMLButtonElement).disabled).toBe(false);
	fireEvent.click(reset);
	expect(slider.getAttribute('aria-valuetext')).toBe('60%');
	expect(rootStyle.getPropertyValue('--appearance-opacity')).toBe('60%');
	expect((screen.getByRole('button', { name: 'Reset appearance and time' }) as HTMLButtonElement).disabled).toBe(true);
});

it('keeps the sidebar hover preference off by default and persists the accessible switch', () => {
	expect(normalizeAppearance({ sidebarHoverExpand: 'true' }).sidebarHoverExpand).toBe(false);
	render(
		<MemoryRouter>
			<AppearanceProvider>
				<AppearancePage />
			</AppearanceProvider>
		</MemoryRouter>
	);
	const toggle = screen.getByRole('switch', { name: 'Expand collapsed sidebar on hover' });
	expect(toggle.getAttribute('aria-checked')).toBe('false');
	fireEvent.click(toggle);
	expect(toggle.getAttribute('aria-checked')).toBe('true');
	expect(JSON.parse(localStorage.getItem(appearanceStorageKey)!).sidebarHoverExpand).toBe(true);
});

it('tracks system changes, preserves accent on quick toggles, and synchronizes other tabs', () => {
	dark = true;
	onSystem?.();
	expect(themeSnapshot().dark).toBe(true);
	setAppearance({ accent: '#722ed1' });
	toggleTheme();
	expect(themeSnapshot()).toEqual({
		...defaultAppearance,
		mode: 'light',
		dark: false,
		accent: '#722ed1'
	});
	onSystem?.();
	expect(themeSnapshot().dark).toBe(false);
	localStorage.setItem(
		appearanceStorageKey,
		JSON.stringify({ mode: 'system', accent: '#d4380d', contentBackground: '#030e1f', opacity: 45 })
	);
	window.dispatchEvent(new StorageEvent('storage', { key: appearanceStorageKey }));
	expect(themeSnapshot()).toEqual({
		mode: 'system',
		dark: true,
		accent: '#d4380d',
		contentBackground: '#030e1f',
		opacity: 45,
		sidebarHoverExpand: false
	});
});

it('keeps preset and extreme custom colors readable on both palettes without changing status colors', () => {
	for (const mode of ['light', 'dark'] as const)
		for (const accent of [...accentPresets.map((p) => p.color), '#ffffff', '#000000', '#eeeeee', '#ff00ff']) {
			const tint = mode === 'dark' ? '#ffffff' : '#000000';
			const { variables: vars, config } = appearanceTheme(mode, accent, tint);
			const surfaces = [
				'--background', '--content-surface', '--card', '--surface', '--surface-elevated',
				'--muted', '--sidebar-bg', '--accent'
			];
			for (const surface of surfaces) {
				expect(contrastRatio(vars['--primary'], vars[surface])).toBeGreaterThanOrEqual(4.5);
				expect(contrastRatio(vars['--primary-border'], vars[surface])).toBeGreaterThanOrEqual(3);
				expect(contrastRatio(vars['--control-border'], vars[surface])).toBeGreaterThanOrEqual(3);
			}
			for (const surface of ['--sidebar-bg', '--muted', '--accent']) {
				expect(contrastRatio(vars['--foreground'], vars[surface])).toBeGreaterThanOrEqual(4.5);
				expect(contrastRatio(vars['--focus-ring'], vars[surface])).toBeGreaterThanOrEqual(3);
			}
			for (const fill of ['--primary-fill', '--primary-fill-hover']) {
				expect(contrastRatio(vars[fill], vars['--primary-fill-foreground'])).toBeGreaterThanOrEqual(4.5);
			}
			expect(config.token?.colorPrimary).toBe(vars['--primary-fill']);
			expect(config.token?.colorPrimaryHover).toBe(vars['--primary-fill-hover']);
			expect(config.token?.colorPrimaryBorder).toBe(vars['--primary-border']);
			expect(config.token?.colorBorder).toBe(vars['--control-border']);
			expect(config.token?.colorInfoText).toBe(vars['--status-info']);
			for (const status of ['success', 'warning', 'danger', 'info', 'neutral']) {
				const key = `--status-${status}`;
				expect(vars[key]).toBe(appearanceTheme(mode).variables[key]);
				expect(contrastRatio(vars[key], mixColor(vars['--card'], vars[key], 0.06))).toBeGreaterThanOrEqual(4.5);
			}
		}
});

it('moves colors on middle-tone backgrounds toward the reachable contrast extreme', () => {
	const background = '#888888';
	expect(contrastRatio(readableColor('#777777', background), background)).toBeGreaterThanOrEqual(4.5);
});

it('applies the real mode and palette controls to both antd and CSS and resets them', async () => {
	const { container } = render(
		<MemoryRouter>
			<AppearanceProvider>
				<AppearancePage />
			</AppearanceProvider>
		</MemoryRouter>
	);
	const controls = within(container.querySelector<HTMLElement>('.appearance-settings')!);
	const header = within(container.querySelector<HTMLElement>('.appearance-page > .table-panel-header')!);
	fireEvent.click(controls.getByRole('radio', { name: 'Dark' }));
	await waitFor(() => expect(document.documentElement.classList.contains('dark')).toBe(true));
	expect(document.documentElement.style.colorScheme).toBe('dark');
	fireEvent.click(controls.getByRole('radio', { name: 'Light' }));
	await waitFor(() => expect(themeSnapshot().dark).toBe(false));
	fireEvent.click(controls.getByRole('radio', { name: 'Technology' }));
	await waitFor(() => expect(document.documentElement.dataset.uiSkin).toBe('navy-tech'));
	expect(JSON.parse(localStorage.getItem(appearanceStorageKey)!)).toMatchObject({ skin: 'navy-tech', mode: 'dark', businessMode: 'light' });
	expect((controls.getByRole('radio', { name: 'Dark' }) as HTMLInputElement).checked).toBe(true);
	expect((controls.getByRole('radio', { name: 'Light' }) as HTMLInputElement).disabled).toBe(true);
	fireEvent.click(controls.getByRole('radio', { name: 'Enhanced' }));
	expect(themeSnapshot().effects).toBe('enhanced');
	expect(document.documentElement.dataset.uiEffects).toBe('enhanced');
	act(() => { toggleTheme(); setAppearance({ mode: 'system' }); });
	expect(themeSnapshot().mode).toBe('dark');
	expect(document.documentElement.style.getPropertyValue('--card')).toBe('#0b213e');
	fireEvent.mouseDown(controls.getByRole('combobox', { name: 'Tech colors' }));
	fireEvent.click(await screen.findByText('Amber'));
	await waitFor(() => expect(themeSnapshot().skinAccent).toBe('#ffd175'));
	expect(document.documentElement.style.getPropertyValue('--card')).not.toBe('#0b213e');
	expect(themeSnapshot().accent).toBe(defaultAppearance.accent);
	fireEvent.click(controls.getByRole('radio', { name: 'Business' }));
	await waitFor(() => expect(document.documentElement.dataset.uiSkin).toBe('standard'));
	expect(themeSnapshot().mode).toBe('light');
	fireEvent.click(controls.getByRole('radio', { name: 'Dark' }));
	await waitFor(() => expect(themeSnapshot().dark).toBe(true));
	fireEvent.mouseDown(controls.getByRole('combobox', { name: 'Accent color' }));
	fireEvent.click(await screen.findByText('Purple', { selector: '.ant-select-item-option-content span' }));
	await waitFor(() => expect(themeSnapshot().accent).toBe('#722ed1'));
	expect(document.documentElement.style.getPropertyValue('--accent')).toBe(
		appearanceTheme('dark', '#722ed1').variables['--accent']
	);
	await act(async () => {
		setAppearance({ accent: '#ffffff' });
		setTimePreferences({ timezone: 'Asia/Shanghai' });
	});
	expect(controls.getByRole('button', { name: 'Custom color #FFFFFF' })).toBeDefined();
	fireEvent.click(header.getByRole('button', { name: 'Reset appearance and time' }));
	await waitFor(() => expect(themeSnapshot()).toEqual({ ...defaultAppearance, dark: false }));
	expect(timeSnapshot()).toEqual(defaultTimePreferences);
	expect((header.getByRole('button', { name: 'Reset appearance and time' }) as HTMLButtonElement).disabled).toBe(true);
	expect(document.documentElement.classList.contains('dark')).toBe(false);
	expect(document.documentElement.style.colorScheme).toBe('light');
});

it('keeps Technology dark across a reload and restores the Business system preference', () => {
	localStorage.setItem(appearanceStorageKey, JSON.stringify({ mode: 'system', skin: 'navy-tech' }));
	stop = initTheme();
	expect(themeSnapshot()).toMatchObject({ dark: true, mode: 'dark', businessMode: 'system' });
	setAppearance({ skin: 'standard' });
	expect(themeSnapshot().mode).toBe('system');
});

it('restores each skin independently after glass, dark-only technology and reload', () => {
  setAppearance({ mode: 'light', accent: '#112233' });
  setAppearance({ skin: 'liquid-glass' });
  setAppearance({ mode: 'dark', glassAccent: '#835ab3', glassEffects: 'light' });
  setAppearance({ skin: 'navy-tech', skinAccent: '#ffd175', effects: 'enhanced' });
  setAppearance({ skin: 'standard' });
  expect(themeSnapshot()).toMatchObject({ mode: 'light', accent: '#112233' });
  setAppearance({ skin: 'liquid-glass' });
  const dispose = initTheme();
  expect(themeSnapshot()).toMatchObject({ skin: 'liquid-glass', mode: 'dark', glassEffects: 'light', glassAccent: '#835ab3' });
  setAppearance({ skin: 'navy-tech' });
  expect(themeSnapshot()).toMatchObject({ effects: 'enhanced', skinAccent: '#ffd175' });
  dispose();
});
