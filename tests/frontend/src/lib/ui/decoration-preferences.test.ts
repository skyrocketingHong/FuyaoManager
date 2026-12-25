// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { calendarStartDate } from 'fuyao-decorations/calendar';
import { Temporal } from '../../../../../frontend/src/lib/time/temporal';
import { allPresetRules, decorationEffects, holidayRules } from '../../../../../frontend/src/lib/ui/decorationCatalog';
import {
	decorationSnapshot, decorationState, decorationStorageKey, initDecorationPreferences, readDecorationRules, resetDecorationRules,
	subscribeDecoration, updateDecorationDisplay, updateDecorationRules
} from '../../../../../frontend/src/lib/ui/decorationPreferences';
import { decorationHolidays, decorationSolarTerms, normalizeDecorationSchedule, selectDecorationRules, type DecorationRule } from 'fuyao-decorations/schedule';

const effects = new Set<string>(decorationEffects.map(effect => effect.id));
const activeOn = (rules: readonly DecorationRule[], time: string) =>
	selectDecorationRules(rules, effects, Temporal.PlainDateTime.from(time)).map(rule => rule.effect);
afterEach(() => localStorage.clear());

it('loads 43 default provider presets, sharing effects across holidays and stacking overlapping dates in list order', () => {
	expect(decorationEffects).toHaveLength(40);
	expect(allPresetRules).toHaveLength(46);
	expect(holidayRules).toHaveLength(43);
	for (const [time, expected] of [
		['2026-01-01', ['fireworks']], ['2026-02-16', ['fireworks']], ['2026-02-17', ['fireworks', 'lantern-court']],
		['2026-03-03', ['lantern-court', 'spring-blossoms']], ['2026-04-05', ['willow-rain', 'solar-qingming', 'spring-blossoms']], ['2026-05-02', ['harbour-shift', 'spring-blossoms']],
		['2026-06-19', ['dragon-regatta', 'summer-pond']], ['2026-08-19', ['magpie-bridge', 'summer-pond']], ['2026-09-25', ['osmanthus-moon', 'autumn-leaves']],
		['2026-10-18', ['chrysanthemum-ridge', 'autumn-leaves']], ['2026-12-13', ['memorial-day']], ['2026-12-25', ['winter-village', 'santa-flight', 'snowfall']],
		['2020-10-01', ['osmanthus-moon', 'vermilion-tower', 'autumn-leaves']]
	] as const) expect(activeOn(holidayRules, time + 'T12:00')).toEqual(expected);

	const july = { id: 'july', effect: 'fireworks', enabled: true, schedule: { mode: 'always' } } as const;
	expect(activeOn([july, ...holidayRules].reverse(), '2026-02-17T12:00')).toEqual(['lantern-court', 'fireworks']);
});

it('appends new seasonal defaults after a saved layout without changing its rows', () => {
  const seasons = ['spring-blossoms', 'summer-pond', 'autumn-leaves'];
  expect(decorationEffects.slice(-4).map(item => item.id)).toEqual(['snowfall', ...seasons]);
  const existing = { id: 'manual', enabled: false, effect: 'snowfall', schedule: { mode: 'always' } } as const;
  const oldDefaults = holidayRules.filter(rule => !seasons.includes(rule.effect)).map(rule => rule.id);
  const chosen = oldDefaults.find(id => id === 'preset:snowfall:christmas')!;
  localStorage.setItem(decorationStorageKey, JSON.stringify({ order: [existing.id, chosen], rules: [existing],
    hidden: oldDefaults.filter(id => id !== chosen), disabled: [chosen] }));
  const loaded = readDecorationRules(localStorage);
  expect(loaded[0]).toEqual(existing);
  expect(loaded[1]).toMatchObject({id: chosen, enabled: false});
  expect(loaded.slice(2).map(rule => rule.effect)).toEqual(seasons);
  for (const [date, effects] of [
    ['2026-02-28', []], ['2026-03-01', [seasons[0]]], ['2026-06-01', [seasons[1]]],
    ['2026-09-01', [seasons[2]]], ['2026-12-01', []]
  ] as const) expect(activeOn(loaded, date + 'T00:00')).toEqual(effects);
});

it('applies each general holiday for one day using the same calendar as its decoration preset', () => {
	expect(decorationHolidays).toHaveLength(13);
	for (const holiday of decorationHolidays) {
		const presetId = holiday.id === 'memorial-day' ? 'national-memorial' : holiday.id;
		const preset = holidayRules.find(rule => rule.id.endsWith(':' + presetId))!;
		const rule: DecorationRule = { ...preset, schedule: { mode: 'holiday', holiday: holiday.id } };
		const date = calendarStartDate(holiday.calendar, holiday.start, 2026)!;
		expect(activeOn([rule], date.toString() + 'T23:59')).toEqual([rule.effect]);
		expect(activeOn([rule], date.add({ days: 1 }).toString() + 'T00:00')).toEqual([]);
	}
});

it('initializes from the merged default presets when older schedule keys are present', () => {
	const oldRule = { id: 'old-rule', effect: 'snowfall', enabled: false, schedule: { mode: 'always' } };
	localStorage.setItem('fuyao-manager-decoration:v1', JSON.stringify([oldRule]));
	const stored = JSON.stringify({ rules: [oldRule], order: [oldRule.id], hidden: holidayRules.map(rule => rule.id) });
	localStorage.setItem('fuyao-manager-decoration:v2', stored);
	localStorage.setItem('fuyao-manager-decoration:v3', stored);
	const stop = initDecorationPreferences();
	try {
		expect(decorationSnapshot()).toEqual(holidayRules);
		expect(readDecorationRules(localStorage)).toEqual(holidayRules);
		expect(localStorage.getItem(decorationStorageKey)).toBeNull();
	} finally { stop(); }
});

it('observes the current schedule key across tabs and preserves current edits on reload', () => {
	const chosen = holidayRules[0];
	const stop = initDecorationPreferences();
	try {
		localStorage.setItem(decorationStorageKey, JSON.stringify({ rules: [], order: [chosen.id],
			hidden: holidayRules.slice(1).map(rule => rule.id), disabled: [chosen.id] }));
		window.dispatchEvent(new StorageEvent('storage', { key: decorationStorageKey, storageArea: localStorage }));
		expect(decorationSnapshot()).toEqual([{ ...chosen, enabled: false }]);
		updateDecorationRules(() => []);
		expect(readDecorationRules(localStorage)).toEqual([]);
	} finally { stop(); }
});

it('resets custom rules, order, disabled flags and hidden defaults back to the default schedule', () => {
	const stop = initDecorationPreferences();
	try {
		const custom = { id: 'custom-night', effect: 'snowfall', enabled: true, schedule: { mode: 'always' as const } };
		updateDecorationRules(() => [
			custom,
			...holidayRules.slice(1).map((rule, index) => index === 0 ? { ...rule, enabled: false } : rule).reverse()
		]);
		expect(decorationSnapshot().some(rule => rule.id === 'custom-night')).toBe(true);
		expect(readDecorationRules(localStorage).some(rule => rule.id === 'custom-night')).toBe(true);

		let notified = 0;
		const unsubscribe = subscribeDecoration(() => { notified++; });
		try {
			resetDecorationRules();
		} finally { unsubscribe(); }
		expect(notified).toBe(1);
		expect(decorationSnapshot()).toEqual(holidayRules);
		expect(readDecorationRules(localStorage)).toEqual(holidayRules);
		expect(JSON.parse(localStorage.getItem(decorationStorageKey)!)).toEqual({ rules: [], order: [], hidden: [], disabled: [] });
	} finally { stop(); }
});

it('saves a solar-term ID and matches its actual civil day as it changes between years', () => {
	expect(new Set(decorationSolarTerms.map(term => term.id)).size).toBe(24);
	const rule: DecorationRule = { id: 'custom-lichun', effect: 'fireworks', enabled: true,
		schedule: { mode: 'solar-term', term: 'lichun' } };
	expect(normalizeDecorationSchedule({mode:'solar-term',term:'unknown'})).toBeUndefined();
	expect(normalizeDecorationSchedule({mode:'solar-term',term:'lichun',start:'02-04'})).toBeUndefined();
	const stop = initDecorationPreferences();
	try {
		updateDecorationRules(() => [rule]);
		const saved = readDecorationRules(localStorage);
		expect(saved).toContainEqual(rule);
		for (const [day, active] of [['2025-02-03',true], ['2025-02-04',false], ['2026-02-03',false], ['2026-02-04',true]] as const) {
			expect(activeOn([rule], day + 'T23:59')).toEqual(active ? ['fireworks'] : []);
		}
	} finally { stop(); }
});


it('stores independent schedule/manual switches and a priority-ordered manual list without touching rules', () => {
	const stop = initDecorationPreferences();
	try {
		expect(decorationState()).toMatchObject({ scheduleEnabled: true, manualEnabled: false, manualItems: [] });
		updateDecorationDisplay({ manualEnabled: true, scheduleEnabled: false, manualItems: [
			{ id: 'b', effect: 'snowfall' },
			{ id: 'a', effect: 'summer-pond', enabled: false },
			{ id: 'b', effect: 'autumn-leaves' },
			{ id: 'c', effect: 'snowfall' },
			{ id: 'bad id', effect: 'winter-village' }
		] });
		expect(decorationState().scheduleEnabled).toBe(false);
		expect(decorationState().manualEnabled).toBe(true);
		expect(decorationState().manualItems).toEqual([
			{ id: 'b', effect: 'snowfall', enabled: true },
			{ id: 'a', effect: 'summer-pond', enabled: false }
		]);
		expect(JSON.parse(localStorage.getItem(decorationStorageKey)!)).toMatchObject({ scheduleEnabled: false, manualEnabled: true });

		updateDecorationRules(() => [{ id: 'r1', effect: 'winter-village', enabled: true, schedule: { mode: 'always' } }]);
		expect(decorationState().manualItems).toHaveLength(2);
		expect(decorationState().scheduleEnabled).toBe(false);

		window.dispatchEvent(new StorageEvent('storage', { key: decorationStorageKey, storageArea: localStorage }));
		expect(decorationState().manualItems.map(item => item.effect)).toEqual(['snowfall', 'summer-pond']);
		expect(decorationState().scheduleEnabled).toBe(false);
		expect(decorationState().manualEnabled).toBe(true);

		updateDecorationDisplay({ manualItems: [decorationState().manualItems[1], decorationState().manualItems[0]] });
		expect(decorationState().manualItems.map(item => item.effect)).toEqual(['summer-pond', 'snowfall']);

		resetDecorationRules();
		expect(decorationState().scheduleEnabled).toBe(true);
		expect(decorationState().manualEnabled).toBe(true);
		expect(decorationState().manualItems.map(item => item.effect)).toEqual(['summer-pond', 'snowfall']);
		expect(decorationSnapshot()).toEqual(holidayRules);
	} finally { stop(); }
});

it('omits default display switches from stored JSON and restores them when cleared', () => {
	const stop = initDecorationPreferences();
	try {
		updateDecorationDisplay({ scheduleEnabled: false });
		expect(JSON.parse(localStorage.getItem(decorationStorageKey)!).scheduleEnabled).toBe(false);
		updateDecorationDisplay({ scheduleEnabled: true, manualEnabled: false, manualItems: [] });
		expect(JSON.parse(localStorage.getItem(decorationStorageKey)!)).toEqual({ rules: [], order: [], hidden: [], disabled: [] });
		expect(decorationState()).toMatchObject({ scheduleEnabled: true, manualEnabled: false, manualItems: [] });
	} finally { stop(); }
});
