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
import { bundledDecorationRuntime } from '../../../../../frontend/src/lib/ui/decorationRuntime';
import {
	decorationSnapshot, decorationStorageKey, initDecorationPreferences, readDecorationRules, updateDecorationDisplay, updateDecorationRules
} from '../../../../../frontend/src/lib/ui/decorationPreferences';
import { normalizeDecorationSchedule, selectDecorationRules, type DecorationRule } from 'fuyao-decorations/schedule';

const snowfall = new Set(['snowfall']);
const always: DecorationRule = { id: 'always', effect: 'snowfall', enabled: true, schedule: { mode: 'always' } };
// Each effect is a direct child of its foreground or background host.
const layersOf = (container: HTMLElement) => [...container.querySelectorAll<HTMLElement>('.fuyao-decoration')];
const stackedIn = (stage: HTMLElement) => [...stage.children].filter(
	(node): node is HTMLElement => node.classList.contains('fuyao-decoration'));

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
	updateDecorationRules(() => []);
	updateDecorationDisplay({ scheduleEnabled: true, manualEnabled: false, manualItems: [] });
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
	expect(effectOn('2026-12-02T12:00')).toEqual(['snowfall']);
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

	const stage = container.querySelector<HTMLElement>('.platform-decoration-stage')!;
	const overlay = stage.querySelector<HTMLElement>('.fuyao-decoration[data-fuyao-effect="snowfall"]')!;
	const flakes = [...overlay.querySelectorAll<SVGSVGElement>('.platform-snow-crystal')];
	expect(overlay.parentElement).toBe(stage);
	expect(stage.getAttribute('aria-hidden')).toBe('true');
	expect(stage.hasAttribute('inert')).toBe(true);
	expect(overlay.getAttribute('aria-hidden')).toBe('true');
	expect(overlay.inert).toBe(true);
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
	await waitFor(() => expect(container.querySelector('.platform-decoration-stage')).toBeNull());
	expect(layersOf(container)).toEqual([]);
});

function Layers({ eligible = true, generation = 1 }: { eligible?: boolean; generation?: number }) {
	const decoration = usePlatformDecoration(eligible, generation);
	return <>{decoration.control}{decoration.overlay}</>;
}

function setAlwaysEffects(...effects: string[]) {
	updateDecorationRules(() => effects.map((effect, index) => ({ ...always, id: `rule-${index}`, effect })));
}

it('fades both planes before pausing the existing scenes and resumes without remounting', async () => {
	setLocale('en-US');
	setAlwaysEffects('winter-village', 'snowfall');
	const { container } = render(<Layers />);
	const planes = [...container.querySelectorAll<HTMLElement>('[data-decoration-stage]')];
	const layers = layersOf(container);
	expect(planes).toHaveLength(2);
	expect(layers).toHaveLength(2);
	let finish!: () => void;
	const finished = new Promise<void>(resolve => { finish = resolve; });
	Object.defineProperty(planes[1], 'getAnimations', {
		value: () => [{ transitionProperty: 'opacity', finished }]
	});
	fireEvent.click(screen.getByRole('button', { name: 'Pause decorations' }));
	expect(planes.every(plane => plane.hasAttribute('data-paused'))).toBe(true);
	expect(layers.every(layer => !layer.hasAttribute('data-paused'))).toBe(true);
	await act(async () => finish());
	expect(layers.every(layer => layer.hasAttribute('data-paused'))).toBe(true);
	fireEvent.click(screen.getByRole('button', { name: 'Resume decorations' }));
	expect(layersOf(container).every((node, index) => node === layers[index])).toBe(true);
	expect(layers.every(layer => !layer.hasAttribute('data-paused'))).toBe(true);
});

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
	const background = container.querySelector('.app-shell > .platform-decoration-background')!;
	const perimeter = background.querySelector('.fuyao-perimeter-stage');
	expect(perimeter).not.toBeNull();
	const snow = stage.querySelector('.platform-snow-crystal');
	const sleigh = stage.querySelector('.santa-flight img');
	const layers = layersOf(container);
	expect(snow).not.toBeNull();
	expect(sleigh).not.toBeNull();
	expect(layers).toHaveLength(2);
	const expectSameScene = () => {
		expect(container.querySelector('.platform-decoration-stage')).toBe(stage);
		expect(container.querySelector('.app-shell > .platform-decoration-background')).toBe(background);
		expect(background.querySelector('.fuyao-perimeter-stage')).toBe(perimeter);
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
	const layers = () => layersOf(container);
	expect(layers().map(node => node.dataset.fuyaoEffect)).toEqual(['winter-village', 'snowfall']);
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
	expect(layers()[1].querySelectorAll('.platform-frost')).toHaveLength(0);
	act(() => setAlwaysEffects('snowfall', 'winter-village'));
	expect(layers().map(node => node.dataset.fuyaoEffect)).toEqual(['winter-village', 'snowfall']);
	expect(layers()[0].parentElement?.className).toBe('platform-decoration-background');
	expect(layers()[1].parentElement?.className).toBe('platform-decoration-stage');
	expect(layers()[1].querySelector('.platform-snow-crystal')).toBe(flakes[0]);
	const persisted = localStorage.getItem(decorationStorageKey);
	fireEvent.click(screen.getByRole('button', { name: 'Pause decorations' }));
	expect(layers().every(node => node.hasAttribute('data-paused'))).toBe(true);
	fireEvent.click(screen.getByRole('button', { name: 'Resume decorations' }));
	expect(layers().every(node => !node.hasAttribute('data-paused'))).toBe(true);
	expect(layers()[1].querySelector('.platform-snow-crystal')).toBe(flakes[0]);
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
	setAlwaysEffects('snowfall', 'lantern-court', 'fireworks');
	const { container } = render(<Layers />);
	expect(layersOf(container).map(node => node.dataset.fuyaoEffect)).toEqual(['lantern-court', 'snowfall', 'fireworks']);
	expect(container.querySelector('.platform-decoration-stage [data-fuyao-effect="fireworks"]')).not.toBeNull();
	expect(container.querySelectorAll('.holiday-scene img.decoration-illustration')).toHaveLength(2);
	expect(container.querySelector('.holiday-scene [hidden]')).toBeNull();
	act(() => {
		updateDecorationDisplay({ manualEnabled: true, manualItems: [{ id: 'manual', effect: 'summer-pond' }] });
		setAlwaysEffects('snowfall', 'lantern-court', 'fireworks', 'memorial-day');
	});
	expect(layersOf(container).map(node => node.dataset.fuyaoEffect)).toEqual(['memorial-day']);
	expect(container.querySelector('.fuyao-perimeter-stage')).toBeNull();
	act(() => { forced = true; window.dispatchEvent(new Event('focus')); });
	expect(layersOf(container)).toEqual([]);
	expect(screen.queryByRole('button')).toBeNull();
});

it('keeps the plates of a motion-only effect under reduced motion and leaves out its petals', () => {
	const original = window.matchMedia;
	vi.spyOn(window, 'matchMedia').mockImplementation(query => ({ ...original(query), matches: query === '(prefers-reduced-motion: reduce)' }));
	setAlwaysEffects('spring-blossoms', 'summer-pond');
	const { container } = render(<Layers />);
	const stage = container.querySelector<HTMLElement>('.platform-decoration-stage')!;
	const background = container.querySelector<HTMLElement>('.platform-decoration-background')!;
	expect(stackedIn(stage).map(layer => layer.dataset.fuyaoEffect)).toEqual(['spring-blossoms']);
	expect(stackedIn(background).map(layer => layer.dataset.fuyaoEffect)).toEqual(['summer-pond']);
	const frames = [...container.querySelectorAll<HTMLElement>('.fuyao-perimeter-frame')];
	expect(frames.map(frame => [frame.dataset.frameEffect, frame.hasAttribute('data-reduced')])).toEqual([['spring-blossoms', true], ['summer-pond', true]]);
	expect(container.querySelector('.fuyao-perimeter-frame[data-frame-effect="spring-blossoms"] .perimeter-top-left')).not.toBeNull();
	expect(container.querySelector('.fuyao-decoration[data-fuyao-effect="spring-blossoms"] .season-particle')).toBeNull();
});

it('shares one background perimeter stage while floating effects stay in front', () => {
	setLocale('en-US');
	setAlwaysEffects('spring-blossoms', 'snowfall', 'summer-pond');
	const { container } = render(<Layers />);
	const stage = container.querySelector<HTMLElement>('.platform-decoration-stage')!;
	const background = container.querySelector<HTMLElement>('.platform-decoration-background')!;
	const perimeter = () => [...background.children].filter(node => node.matches('.fuyao-perimeter-stage'));
	const frames = () => [...background.querySelectorAll<HTMLElement>('.fuyao-perimeter-stage > .fuyao-perimeter-frame')];
	expect(background.getAttribute('aria-hidden')).toBe('true');
	expect(background.hasAttribute('inert')).toBe(true);
	expect(stackedIn(stage).map(layer => layer.dataset.fuyaoEffect)).toEqual(['spring-blossoms', 'snowfall']);
	expect(stackedIn(background).map(layer => layer.dataset.fuyaoEffect)).toEqual(['summer-pond']);
	expect([...stage.children].every(node => node.matches('.fuyao-decoration'))).toBe(true);
	expect([...background.children].every(node => node.matches('.fuyao-decoration, .fuyao-perimeter-stage'))).toBe(true);
	expect(perimeter()).toHaveLength(1);
	expect(frames().map(frame => frame.dataset.frameEffect)).toEqual(['spring-blossoms', 'snowfall', 'summer-pond']);
	const plates = (effect: string) =>
		[...container.querySelectorAll(`.fuyao-perimeter-frame[data-frame-effect="${effect}"] > img`)].map(img => img.className);
	expect(plates('spring-blossoms')).toEqual(['perimeter-left', 'perimeter-right', 'perimeter-bottom-left', 'perimeter-bottom-right', 'perimeter-top-left', 'perimeter-top-right']);
	expect(plates('summer-pond')).toEqual(['perimeter-left', 'perimeter-right', 'perimeter-top-left', 'perimeter-top-right']);

	fireEvent.click(screen.getByRole('button', { name: 'Pause decorations' }));
	expect(layersOf(container).every(layer => layer.hasAttribute('data-paused'))).toBe(true);
	expect(frames().every(frame => frame.hasAttribute('data-paused'))).toBe(true);
	fireEvent.click(screen.getByRole('button', { name: 'Resume decorations' }));
	expect(layersOf(container).some(layer => layer.hasAttribute('data-paused'))).toBe(false);
	expect(frames().some(frame => frame.hasAttribute('data-paused'))).toBe(false);

	// Snowfall keeps its plates, and the stage leaves once the last effect with plates is destroyed.
	act(() => setAlwaysEffects('snowfall'));
	expect(container.querySelector('.platform-decoration-stage')).toBe(stage);
	expect([...stage.children].map(node => node.className)).toEqual(['fuyao-decoration']);
	expect([...background.children].map(node => node.className)).toEqual(['fuyao-perimeter-stage']);
	expect(stackedIn(stage)[0].dataset.fuyaoEffect).toBe('snowfall');
	expect(frames().map(frame => frame.dataset.frameEffect)).toEqual(['snowfall']);
	act(() => setAlwaysEffects());
	expect(container.querySelector('.platform-decoration-stage')).toBeNull();
	expect(container.querySelector('.platform-decoration-background')).toBeNull();
});

it('reorders surviving nodes on each side of the content and mounts only a missing effect', () => {
	const mount = vi.spyOn(bundledDecorationRuntime, 'mountDecoration');
	setAlwaysEffects('winter-village', 'snowfall', 'santa-flight', 'lantern-court');
	const { container } = render(<Layers />);
	const stage = container.querySelector<HTMLElement>('.platform-decoration-stage')!;
	const background = container.querySelector<HTMLElement>('.platform-decoration-background')!;
	const [village, lantern] = stackedIn(background);
	const [snow, sleigh] = stackedIn(stage);
	expect(layersOf(container).map(layer => layer.dataset.fuyaoEffect)).toEqual(['winter-village', 'lantern-court', 'snowfall', 'santa-flight']);
	expect(mount).toHaveBeenCalledTimes(4);

	act(() => setAlwaysEffects('lantern-court', 'santa-flight', 'snowfall', 'winter-village'));
	expect(stackedIn(background)[0]).toBe(lantern);
	expect(stackedIn(background)[1]).toBe(village);
	expect(stackedIn(stage)[0]).toBe(sleigh);
	expect(stackedIn(stage)[1]).toBe(snow);
	expect(mount).toHaveBeenCalledTimes(4);

	act(() => setAlwaysEffects('lantern-court', 'snowfall', 'autumn-leaves', 'winter-village'));
	expect(stackedIn(stage).map(layer => layer.dataset.fuyaoEffect)).toEqual(['snowfall', 'autumn-leaves']);
	expect(stackedIn(stage)[0]).toBe(snow);
	expect(stackedIn(background)[0]).toBe(lantern);
	expect(stackedIn(background)[1]).toBe(village);
	expect(mount).toHaveBeenCalledTimes(5);
});

it('keeps one working stage when an older browser module ignores the background option', () => {
	const mount = bundledDecorationRuntime.mountDecoration;
	vi.spyOn(bundledDecorationRuntime, 'mountDecoration').mockImplementation((host, id, options) =>
		mount(host, id, { reducedMotion: options?.reducedMotion, paused: options?.paused }));
	setAlwaysEffects('summer-pond', 'snowfall');
	const { container } = render(<Layers />);
	const stage = container.querySelector<HTMLElement>('.platform-decoration-stage')!;
	const [pond, snow] = stackedIn(stage);
	expect(container.querySelector('.platform-decoration-background')?.childElementCount).toBe(0);
	act(() => setAlwaysEffects('snowfall', 'summer-pond'));
	expect(stackedIn(stage)[0]).toBe(snow);
	expect(stackedIn(stage)[1]).toBe(pond);
	expect([...stage.querySelectorAll<HTMLElement>('.fuyao-perimeter-frame')].map(node => node.dataset.frameEffect))
		.toEqual(['snowfall', 'summer-pond']);
});

it('coexists manual priority display with schedules under independent switches and preserves live nodes', () => {
	setLocale('en-US');
	setAlwaysEffects('lantern-court', 'snowfall');
	updateDecorationDisplay({ manualEnabled: true, manualItems: [
		{ id: 'm-pond', effect: 'summer-pond' },
		{ id: 'm-snow', effect: 'snowfall' }
	] });
	const { container } = render(<Layers />);
	const ids = () => layersOf(container).map(layer => layer.dataset.fuyaoEffect);
	const seasons = () => Array.from(container.querySelectorAll<HTMLElement>('.platform-decoration-background .fuyao-perimeter-frame[data-frame-tier="season"]'),
		frame => frame.dataset.frameEffect);
	expect(ids()).toEqual(['summer-pond', 'lantern-court', 'snowfall']);
	expect(seasons()).toEqual(['summer-pond', 'snowfall']);
	const snowLayer = container.querySelector<HTMLElement>('.platform-decoration-stage > .fuyao-decoration')!;
	const snowCrystal = snowLayer.querySelector('.platform-snow-crystal');

	act(() => updateDecorationDisplay({ scheduleEnabled: false }));
	expect(ids()).toEqual(['summer-pond', 'snowfall']);
	expect(layersOf(container)[1]).toBe(snowLayer);
	expect(snowLayer.querySelector('.platform-snow-crystal')).toBe(snowCrystal);

	act(() => updateDecorationDisplay({ manualItems: [
		{ id: 'm-snow', effect: 'snowfall' },
		{ id: 'm-pond', effect: 'summer-pond' }
	] }));
	expect(ids()).toEqual(['summer-pond', 'snowfall']);
	expect(seasons()).toEqual(['snowfall', 'summer-pond']);
	expect(layersOf(container)[1]).toBe(snowLayer);

	act(() => updateDecorationDisplay({ manualEnabled: false }));
	expect(container.querySelector('.platform-decoration-stage')).toBeNull();

	act(() => updateDecorationDisplay({ scheduleEnabled: true }));
	expect(ids()).toEqual(['lantern-court', 'snowfall']);
});
