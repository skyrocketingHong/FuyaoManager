// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { bundledDecorationRuntime, loadDecorationRuntime } from '../../../../../frontend/src/lib/ui/decorationRuntime';

const version = '27.0.3';
const releasePath = `/decorations/versions/${version}/`;
const manifest = { contract: 'fuyao.decorations.browser/v1', version };
const replacement = {
	decorationPacks: [{ id: 'decoration.seasonal', effects: [{ id: 'new-scene', label: 'New scene',
		presets: [{ id: 'all-day', label: 'All day', schedule: { mode: 'always' } }] }] }],
	mountDecoration: vi.fn(),
	supportsReducedMotion: () => true,
	selectDecorationRules: bundledDecorationRuntime.selectDecorationRules,
	mountDecorationCalendar: bundledDecorationRuntime.mountDecorationCalendar
};

const releaseStyles = () => [...document.head.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')];

afterEach(() => {
	for (const link of releaseStyles()) link.remove();
	localStorage.clear();
	vi.unstubAllGlobals();
});

it('selects one release for the whole document after its stylesheet is ready', async () => {
	const preferences = await import('../../../../../frontend/src/lib/ui/decorationPreferences');
	const fetchManifest = vi.fn(async () => Response.json(manifest));
	const importModule = vi.fn(async () => replacement);
	vi.stubGlobal('fetch', fetchManifest);
	const old = { id: 'preset:winter-village:christmas', effect: 'winter-village', enabled: false, schedule: { mode: 'always' } };
	localStorage.setItem(preferences.decorationStorageKey, JSON.stringify({ rules: [old], order: [old.id], hidden: [], disabled: [old.id] }));
	const obsolete = { ...old, id: 'old-custom-rule', enabled: true };
	localStorage.setItem('fuyao-manager-decoration:v3', JSON.stringify({ rules: [obsolete], order: [obsolete.id], hidden: [] }));
	const ready = preferences.initDecorationRuntime(() => loadDecorationRuntime(importModule));
	expect(preferences.initDecorationRuntime()).toBe(ready);
	expect(preferences.decorationState().runtime).toBeNull();
	await vi.waitFor(() => expect(releaseStyles()[0].getAttribute('href')).toBe(`${releasePath}style.css`));
	expect(releaseStyles()[0].media).toBe('not all');
	releaseStyles()[0].dispatchEvent(new Event('load'));
	await ready;
	expect(fetchManifest).toHaveBeenCalledExactlyOnceWith('/decorations/current.json', expect.objectContaining({ redirect: 'error', mode: 'same-origin' }));
	expect(importModule).toHaveBeenCalledExactlyOnceWith(`${releasePath}index.js`);
	expect(releaseStyles()[0].hasAttribute('media')).toBe(false);
	const { runtime, rules } = preferences.decorationState();
	expect(rules.map(rule => rule.id)).toEqual(['preset:new-scene:all-day']);
	expect(runtime?.mountDecoration).toBe(replacement.mountDecoration);
	expect(runtime?.staticEffects).toEqual(new Set(['new-scene']));
	expect(runtime?.mountDecorationCalendar).toBe(replacement.mountDecorationCalendar);
	expect(runtime?.selectDecorationRules(rules, runtime.availableEffects).map(rule => rule.effect)).toEqual(['new-scene']);

	preferences.updateDecorationRules(current => current.map(rule => ({ ...rule, enabled: false })));
	const stored = JSON.parse(localStorage.getItem(preferences.decorationStorageKey)!);
	expect(stored.rules).toContainEqual(old);
	expect(stored.order[0]).toBe(old.id);
	expect(stored.disabled).toEqual([old.id, 'preset:new-scene:all-day']);
});

it('removes a failed release stylesheet and selects only the bundled styles and runtime', async () => {
	vi.stubGlobal('fetch', vi.fn(async () => Response.json(manifest)));
	const result = loadDecorationRuntime(async () => replacement);
	await vi.waitFor(() => expect(releaseStyles()[0].getAttribute('href')).toBe(`${releasePath}style.css`));
	releaseStyles()[0].dispatchEvent(new Event('error'));
	await vi.waitFor(() => expect(releaseStyles()).toHaveLength(2));
	expect(releaseStyles().some(link => link.href.includes(releasePath))).toBe(false);
	for (const link of releaseStyles()) link.dispatchEvent(new Event('load'));
	await expect(result).resolves.toBe(bundledDecorationRuntime);
});

it.each(['../27.0.3', '27.00.3', '27.0.3\n'])('never imports a release URL for version %j', async invalid => {
	vi.stubGlobal('fetch', vi.fn(async () => Response.json({ ...manifest, version: invalid })));
	const importModule = vi.fn();
	const result = loadDecorationRuntime(importModule);
	await vi.waitFor(() => expect(releaseStyles()).toHaveLength(2));
	for (const link of releaseStyles()) link.dispatchEvent(new Event('load'));
	await expect(result).resolves.toBe(bundledDecorationRuntime);
	expect(importModule).not.toHaveBeenCalled();
});


it('uses remote selectDisplayEffects when exported and falls back to the bundled selector otherwise', async () => {
	vi.stubGlobal('fetch', vi.fn(async () => Response.json(manifest)));
	const load = async (module: Record<string, unknown>) => {
		const promise = loadDecorationRuntime(async () => module);
		await vi.waitFor(() => expect(releaseStyles().length).toBeGreaterThan(0));
		for (const link of releaseStyles()) link.dispatchEvent(new Event('load'));
		return promise;
	};
	const legacy = await load({ ...replacement });
	expect(typeof legacy?.selectDisplayEffects).toBe('function');
	expect(legacy?.selectDisplayEffects({
		scheduleEnabled: false, manualEnabled: true, manualItems: [{ id: 'm1', effect: 'new-scene' }]
	}, new Set(['new-scene']))).toEqual(['new-scene']);

	for (const link of releaseStyles()) link.remove();
	const custom = vi.fn(() => ['custom-effect']);
	const remote = await load({ ...replacement, selectDisplayEffects: custom });
	remote?.selectDisplayEffects({}, new Set());
	expect(custom).toHaveBeenCalledTimes(1);
});
