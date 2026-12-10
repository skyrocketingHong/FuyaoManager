// @vitest-environment jsdom
import { App, ConfigProvider } from 'antd';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { usePlatformDecoration } from '../../../../../frontend/src/components/decoration/PlatformDecoration';
import AppShell from '../../../../../frontend/src/components/layout/AppShell';
import DecorationSettings from '../../../../../frontend/src/pages/appearance/DecorationSettings';
import { setLocale } from '../../../../../frontend/src/lib/i18n/index';
import * as session from '../../../../../frontend/src/lib/session/index';
import * as siteList from '../../../../../frontend/src/lib/sites/site-list';
import { appearanceStorageKey } from '../../../../../frontend/src/lib/theme/index';
import { Temporal } from '../../../../../frontend/src/lib/time/temporal';
import {
	decorationSnapshot, decorationStorageKey, initDecorationPreferences, readDecorationRules, updateDecorationRules
} from '../../../../../frontend/src/lib/ui/decorationPreferences';
import { normalizeDecorationSchedule, selectDecorationRules, type DecorationRule } from 'fuyao-decorations/schedule';

const snowfall = new Set(['snowfall']);
const always: DecorationRule = { id: 'always', effect: 'snowfall', enabled: true, schedule: { mode: 'always' } };

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
	updateDecorationRules(() => []);
	localStorage.removeItem(appearanceStorageKey);
	localStorage.removeItem(decorationStorageKey);
});

it('uses the first available matching rule with an inclusive date restriction and an exclusive time end', () => {
	const rules: DecorationRule[] = [
		{ ...always, id: 'unknown', effect: 'missing-effect' },
		{ ...always, id: 'disabled', enabled: false },
		{
			...always, id: 'overnight', schedule: { mode: 'daily', start: '22:00', end: '06:00' },
			dateRange: { start: '2027-01-01', end: '2027-01-02' }
		},
		always
	];
	const match = (local: string) => selectDecorationRules(rules, snowfall, Temporal.PlainDateTime.from(local))[0]?.id;
	expect(match('2026-12-31T22:00')).toBe('always');
	expect(match('2027-01-01T21:59:59.999')).toBe('always');
	expect(match('2027-01-01T22:00')).toBe('overnight');
	expect(match('2027-01-02T05:59:59.999')).toBe('overnight');
	expect(match('2027-01-02T06:00')).toBe('always');
	expect(match('2027-01-03T01:00')).toBe('always');
});

it('validates real calendar times and applies an annual holiday, winter, and a one-time range', () => {
	const match = (schedule: DecorationRule['schedule'], local: string) =>
		selectDecorationRules([{ ...always, schedule }], snowfall, Temporal.PlainDateTime.from(local))[0]?.id;
	expect(match({ mode: 'holiday', holiday: 'christmas' }, '2031-12-25T18:35')).toBe('always');
	expect(match({ mode: 'period', period: 'winter' }, '2031-02-28T18:35')).toBe('always');
	expect(match({ mode: 'period', period: 'winter' }, '2031-03-01T00:00')).toBeUndefined();
	const custom = { mode: 'custom', start: '2028-02-29T08:00', end: '2028-02-29T08:40' } as const;
	expect(normalizeDecorationSchedule(custom)).toEqual(custom);
	expect(normalizeDecorationSchedule({ ...custom, start: '2027-02-29T08:00' })).toBeUndefined();
	expect(normalizeDecorationSchedule({ mode: 'daily', start: '22:00', end: '22:00' })).toBeUndefined();
	expect(match(custom, '2028-02-29T08:00')).toBe('always');
	expect(match(custom, '2028-02-29T08:40')).toBeUndefined();
});

it('matches Mid-Autumn by the Chinese calendar and the memorial day on December 13', () => {
	localStorage.clear();
	const defaults = readDecorationRules(localStorage);
	const effects = new Set(defaults.map(rule => rule.effect));
	const effectOn = (date: string) => selectDecorationRules(defaults, effects, Temporal.PlainDateTime.from(date)).map(rule => rule.effect);
	expect(effectOn('2025-10-06T12:00')).toContain('osmanthus-moon');
	expect(effectOn('2026-09-25T12:00')).toContain('osmanthus-moon');
	expect(effectOn('2026-09-24T12:00')).toEqual(['autumn-leaves']);
	expect(effectOn('1995-10-09T12:00')).toEqual(['solar-hanlu', 'autumn-leaves']); // Leap eighth month, without Mid-Autumn
	expect(effectOn('2026-12-02T12:00')).toEqual([]);
	expect(effectOn('2026-12-13T12:00')).toContain('memorial-day');
});

it('uses default schedules and preserves appearance preferences while saving current rules separately', () => {
	const appearance = JSON.stringify({ mode: 'dark', decoration: { effect: 'snowfall', schedule: { mode: 'always' } } });
	localStorage.setItem(appearanceStorageKey, appearance);
	const stop = initDecorationPreferences();
	try {
		expect(decorationSnapshot().some(rule => rule.id === 'legacy')).toBe(false);
		updateDecorationRules(() => [always]);
		expect(readDecorationRules(localStorage)).toEqual([always]);
		expect(localStorage.getItem(appearanceStorageKey)).toBe(appearance);
		updateDecorationRules(() => []);
		expect(readDecorationRules(localStorage)).toEqual([]);
	} finally {
		stop();
	}
});

function DisplaySettings() {
	const decoration = usePlatformDecoration(true, 1);
	return <>{decoration.control}{decoration.overlay}<DecorationSettings /></>;
}

it('adds a rule, renders random six-way snow and resumes the same particles without changing the schedule', async () => {
	setLocale('en-US');
	updateDecorationRules(() => []);
	const router = createMemoryRouter([{ path: '/', element: <DisplaySettings /> }]);
	const { container } = render(<ConfigProvider theme={{ token: { motion: false } }}>
		<App><RouterProvider router={router} /></App>
	</ConfigProvider>);
	const add = screen.getByRole('button', { name: 'Add rule' });
	add.focus();
	fireEvent.click(add);
	const dialog = await screen.findByRole('dialog', { name: 'Add rule' });
	expect(within(dialog).getByRole('combobox', { name: 'Schedule' })).toBeDefined();
	fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
	await screen.findByRole('switch', { name: 'Enable rule 1', checked: true });
	await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

	const overlay = container.querySelector('.platform-decoration')!;
	const flakes = [...overlay.querySelectorAll<SVGSVGElement>('.platform-snow-crystal')];
	expect(overlay.getAttribute('aria-hidden')).toBe('true');
	expect(overlay.hasAttribute('inert')).toBe(true);
	expect(flakes).toHaveLength(Math.max(36, Math.min(108, Math.round(window.innerWidth / 16))));
	const dust = flakes.filter((flake) => flake.hasAttribute('data-snow-dust'));
	const crystals = flakes.filter((flake) => !flake.hasAttribute('data-snow-dust'));
	expect(dust.length).toBeGreaterThan(0);
	expect(crystals.length).toBeGreaterThan(0);
	expect(crystals.every((flake) => flake.querySelectorAll('.crystal-arm').length === 6)).toBe(true);
	expect(new Set(crystals.map((flake) => flake.firstElementChild?.getAttribute('d'))).size).toBeGreaterThan(1);
	const savedRules = localStorage.getItem(decorationStorageKey);
	fireEvent.click(screen.getByRole('button', { name: 'Pause Snowfall' }));
	expect(overlay.hasAttribute('data-paused')).toBe(true);
	fireEvent.click(screen.getByRole('button', { name: 'Resume Snowfall' }));
	expect(overlay.hasAttribute('data-paused')).toBe(false);
	expect(overlay.querySelector('.platform-snow-crystal')).toBe(flakes[0]);
	expect(localStorage.getItem(decorationStorageKey)).toBe(savedRules);
	fireEvent.click(screen.getByRole('switch', { name: 'Enable rule 1' }));
	await waitFor(() => expect(container.querySelector('.platform-decoration')).toBeNull());
});

function Layers({ eligible = true, generation = 1 }: { eligible?: boolean; generation?: number }) {
	const decoration = usePlatformDecoration(eligible, generation);
	return <>{decoration.control}{decoration.overlay}</>;
}

function setAlwaysEffects(...effects: string[]) {
	updateDecorationRules(() => effects.map((effect, index) => ({ ...always, id: `rule-${index}`, effect })));
}

it('preserves the same snow and sleigh nodes across pages and suspends them in the editor', async () => {
	setLocale('en-US');
	setAlwaysEffects('snowfall', 'santa-flight');
	vi.spyOn(session, 'sessionSnapshot').mockReturnValue({ ...session.sessionSnapshot(), status: 'authenticated' });
	vi.spyOn(siteList, 'loadSiteList').mockResolvedValue(undefined);
	const NativeRequest = globalThis.Request;
	vi.stubGlobal('Request', class extends NativeRequest {
		constructor(input: RequestInfo | URL, init?: RequestInit) {
			super(input, init ? { ...init, signal: undefined } : init);
		}
	});
	const router = createMemoryRouter([{
		path: '/',
		element: <AppShell><Outlet /></AppShell>,
		children: [
			{ path: 'content/posts', element: <p>Article list</p> },
			{ path: 'content/posts/new', element: <p>Article editor</p> },
			{ path: 'appearance', element: <p>Appearance settings</p> }
		]
	}], { initialEntries: ['/content/posts'] });
	const { container } = render(<RouterProvider router={router} />);
	const stage = container.querySelector('.platform-decoration-stage')!;
	const snow = stage.querySelector('.platform-snow-crystal');
	const sleigh = stage.querySelector('.santa-flight img');
	const layers = [...stage.querySelectorAll('.platform-decoration')];
	expect(snow).not.toBeNull();
	expect(sleigh).not.toBeNull();
	expect(layers).toHaveLength(2);
	const expectSameScene = () => {
		expect(container.querySelector('.platform-decoration-stage')).toBe(stage);
		expect(stage.querySelector('.platform-snow-crystal')).toBe(snow);
		expect(stage.querySelector('.santa-flight img')).toBe(sleigh);
	};

	await act(() => router.navigate('/appearance'));
	await screen.findByText('Appearance settings');
	expectSameScene();
	expect(layers.every(layer => !layer.hasAttribute('data-paused'))).toBe(true);

	await act(() => router.navigate('/content/posts/new'));
	await screen.findByText('Article editor');
	expectSameScene();
	expect(layers.every(layer => layer.hasAttribute('data-paused'))).toBe(true);
	expect(screen.queryByRole('button', { name: 'Pause decorations' })).toBeNull();

	await act(() => router.navigate(-1));
	await screen.findByText('Appearance settings');
	expectSameScene();
	expect(layers.every(layer => !layer.hasAttribute('data-paused'))).toBe(true);
});

it('mounts the PNG blossom and autumn sprite scenes and the multi-layer summer pond', () => {
	setAlwaysEffects('spring-blossoms', 'summer-pond', 'autumn-leaves');
	const { container } = render(<Layers />);
	const petals = container.querySelectorAll('.spring-blossoms .season-particle');
	const leaves = container.querySelectorAll('.autumn-leaves .season-particle');
	expect(petals).toHaveLength(36);
	expect(leaves).toHaveLength(32);
	expect(container.querySelector('.spring-blossoms')?.getAttribute('data-season-atlas')).toBe('png');
	expect(container.querySelector('.autumn-leaves')?.getAttribute('data-season-atlas')).toBe('png');
	expect(container.querySelector('.pond-left .pond-koi')?.getAttribute('src')).toContain('summer-pond-koi.png');
	expect(container.querySelector('.pond-left .pond-frog')?.getAttribute('src')).toContain('summer-pond-frog.png');
	expect(container.querySelector('.pond-bank .season-particle')).toBeNull();
});

it('stacks the winter village with the random six-arm snow crystals, preserving identity through reorder and pause', () => {
	setLocale('en-US');
	setAlwaysEffects('winter-village', 'snowfall', 'winter-village');
	let step = 0;
	vi.spyOn(Math, 'random').mockImplementation(() => (++step % 13) / 13);
	const { container, rerender } = render(<Layers />);
	const layers = () => [...container.querySelectorAll<HTMLElement>('.platform-decoration')];
	expect(layers().map(node => node.dataset.effect)).toEqual(['winter-village', 'snowfall']);
	expect(layers()[0].querySelector('img')?.getAttribute('src')).toContain('winter-village.png');
	expect(layers()[0].querySelector('.holiday-base')?.getAttribute('src')).toContain('winter-village-base.png');
	expect(layers()[0].querySelector('.holiday-detail')?.getAttribute('src')).toContain('winter-village-detail.png');
	const flakes = [...layers()[1].querySelectorAll<SVGSVGElement>('.platform-snow-crystal')];
	expect(flakes).toHaveLength(Math.max(36, Math.min(108, Math.round(window.innerWidth / 16))));
	const dust = flakes.filter(flake => flake.hasAttribute('data-snow-dust'));
	const crystals = flakes.filter(flake => !flake.hasAttribute('data-snow-dust'));
	expect(dust.length).toBeGreaterThan(0);
	expect(crystals.length).toBeGreaterThan(0);
	expect(new Set(crystals.map(flake => flake.firstElementChild?.getAttribute('d'))).size).toBeGreaterThan(1);
	expect(new Set(flakes.map(flake => flake.getAttribute('width'))).size).toBeGreaterThan(1);
	const near = flakes.filter(flake => flake.hasAttribute('data-near'));
	expect(near.length).toBeGreaterThan(0);
	expect(near.every(flake => flake.querySelector('.snow-gleam .snow-glint'))).toBe(true);
	const far = flakes.filter(flake => !flake.hasAttribute('data-near'));
	expect(far.some(flake => flake.querySelector('.snow-glint'))).toBe(true);
	expect(far.some(flake => !flake.querySelector('.snow-glint'))).toBe(true);
	expect([...crystals[0].querySelectorAll('.crystal-arm')].map(arm => arm.getAttribute('transform')))
		.toEqual([0, 60, 120, 180, 240, 300].map(angle => `rotate(${angle})`));
	expect(layers()[1].querySelector('.platform-snowbank-crest')).not.toBeNull();
	expect(layers()[1].querySelectorAll('.platform-frost')).toHaveLength(4);
	act(() => setAlwaysEffects('snowfall', 'winter-village'));
	expect(layers().map(node => node.dataset.effect)).toEqual(['snowfall', 'winter-village']);
	expect(layers()[0].querySelector('.platform-snow-crystal')).toBe(flakes[0]);
	const persisted = localStorage.getItem(decorationStorageKey);
	fireEvent.click(screen.getByRole('button', { name: 'Pause decorations' }));
	expect(layers().every(node => node.hasAttribute('data-paused'))).toBe(true);
	fireEvent.click(screen.getByRole('button', { name: 'Resume decorations' }));
	expect(layers().every(node => !node.hasAttribute('data-paused'))).toBe(true);
	expect(layers()[0].querySelector('.platform-snow-crystal')).toBe(flakes[0]);
	expect(localStorage.getItem(decorationStorageKey)).toBe(persisted);
	rerender(<Layers eligible={false} />);
	expect(layers()).toEqual([]);
	expect(screen.queryByRole('button')).toBeNull();
});

it('keeps illustrations and the memorial grayscale static under reduced motion, and suppresses every layer in forced colors', () => {
	const original = window.matchMedia;
	let forced = false;
	vi.spyOn(window, 'matchMedia').mockImplementation(query => ({
		...original(query), matches: query === '(prefers-reduced-motion: reduce)' || (forced && query === '(forced-colors: active)')
	}));
	setAlwaysEffects('snowfall', 'lantern-court', 'fireworks', 'memorial-day');
	const { container } = render(<Layers />);
	expect([...container.querySelectorAll<HTMLElement>('.platform-decoration')].map(node => node.dataset.effect))
		.toEqual(['lantern-court', 'fireworks', 'memorial-day']);
	expect(container.querySelectorAll('.holiday-scene img.decoration-illustration')).toHaveLength(2);
	expect(container.querySelector('.holiday-scene [hidden]')).toBeNull();
	act(() => { forced = true; window.dispatchEvent(new Event('focus')); });
	expect(container.querySelector('.platform-decoration')).toBeNull();
	expect(screen.queryByRole('button')).toBeNull();
});
