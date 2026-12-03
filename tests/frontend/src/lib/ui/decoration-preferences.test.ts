// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { calendarStartDate } from '../../../../../frontend/src/lib/time/calendarInterval';
import { Temporal } from '../../../../../frontend/src/lib/time/temporal';
import { allPresetRules, decorationEffects, holidayRules } from '../../../../../frontend/src/lib/ui/decorationCatalog';
import {
	decorationSnapshot, decorationStorageKey, initDecorationPreferences, readDecorationRules, updateDecorationRules
} from '../../../../../frontend/src/lib/ui/decorationPreferences';
import { decorationHolidays, decorationSolarTerms, normalizeDecorationSchedule, selectDecorationRules, type DecorationRule } from '../../../../../frontend/src/lib/ui/decorationSchedule';

const v1 = 'fuyao-manager-decoration:v1';
const effects = new Set<string>(decorationEffects.map(effect => effect.id));
const activeOn = (rules: readonly DecorationRule[], time: string) =>
	selectDecorationRules(rules, effects, Temporal.PlainDateTime.from(time)).map(rule => rule.effect);
const previousDefaults = ['new-year', 'labour-day', 'mid-autumn', 'memorial-day', 'national-day', 'christmas'].map(id => ({
	id: 'holiday-' + id, enabled: true, effect: id, schedule: { mode: 'holiday', holiday: id }
}));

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

it('migrates dated v2 recurrences while distinguishing a stock holiday from a custom first year', () => {
	const previousKey = 'fuyao-manager-decoration:v2';
	const old = [
		{ id: 'preset:fireworks:new-year', effect: 'fireworks', enabled: true,
			schedule: { mode: 'calendar', calendar: 'gregorian', start: '2020-01-01', days: 1, repeat: 'yearly' } },
		{ id: 'saved-custom', effect: 'fireworks', enabled: true,
			schedule: { mode: 'calendar', calendar: 'gregorian', start: '2030-01-01', days: 1, repeat: 'yearly', count: 2 } }
	];
	old.push({ ...old[0], id: 'same-date-different-rule' });
	localStorage.setItem(previousKey, JSON.stringify({ rules: old, order: old.map(rule => rule.id), hidden: holidayRules.map(rule => rule.id).filter(id => id !== old[0].id) }));
	const stop = initDecorationPreferences();
	try {
		const [template, custom, custom2020] = decorationSnapshot();
		expect(template.schedule).toEqual({ mode: 'calendar', calendar: 'gregorian', start: '01-01', days: 1, repeat: 'yearly' });
		expect(custom.schedule).toEqual({ ...template.schedule, since: '2030-01-01', count: 2 });
		expect(custom2020.schedule).toEqual({ ...template.schedule, since: '2020-01-01' });
		expect(activeOn([custom], '2029-01-01T12:00')).toEqual([]);
		expect(activeOn([custom], '2031-01-01T12:00')).toEqual(['fireworks']);
		expect(activeOn([custom], '2032-01-01T12:00')).toEqual([]);
		expect(JSON.parse(localStorage.getItem(decorationStorageKey)!).rules).toEqual([template, custom, custom2020]);
		expect(readDecorationRules(localStorage)).toEqual([template, custom, custom2020]);
	} finally { stop(); }
});

it('extends an untouched v1 schedule, retaining the relative order of existing holiday rows', () => {
	localStorage.setItem(v1, JSON.stringify([...previousDefaults].reverse()));
	const migrated = readDecorationRules(localStorage);
	expect(migrated).toHaveLength(43);
	expect(migrated.slice(0, 3).map(rule => rule.effect)).toEqual(['winter-village', 'snowfall', 'vermilion-tower']);
	expect(activeOn(migrated, '2026-12-25T12:00')).toEqual(['winter-village', 'snowfall', 'santa-flight']);
});

it('preserves a custom Christmas range and duplicates its original snow only on that range', () => {
	const custom = { id: 'my-christmas', enabled: true, effect: 'christmas',
		schedule: { mode: 'custom', start: '2026-07-01T10:00', end: '2026-07-01T12:00' } };
	localStorage.setItem(v1, JSON.stringify([custom]));
	const stop = initDecorationPreferences();
	try {
		const migrated = decorationSnapshot();
		expect(migrated.map(rule => [rule.effect, rule.schedule])).toEqual([
			['winter-village', custom.schedule], ['snowfall', custom.schedule]
		]);
		expect(migrated[0].id).toBe('my-christmas');
		expect(activeOn(migrated, '2026-07-01T10:00')).toEqual(['winter-village', 'snowfall']);
		expect(activeOn(migrated, '2026-07-01T12:00')).toEqual([]);
		expect(activeOn(migrated, '2026-12-25T12:00')).toEqual([]);
		expect(readDecorationRules(localStorage)).toEqual(migrated);
		expect(JSON.parse(localStorage.getItem(v1)!)).toEqual([custom]);
	} finally { stop(); }
});

it('retains edited, disabled, removed and empty legacy schedules across tab reloads', () => {
	const disabled = { ...previousDefaults[5], enabled: false };
	const changed = { ...previousDefaults[0], effect: 'mid-autumn', schedule: { mode: 'always' } };
	localStorage.setItem(v1, JSON.stringify([disabled, changed]));
	const stop = initDecorationPreferences();
	try {
		expect(decorationSnapshot().map(rule => [rule.effect, rule.enabled])).toEqual([
			['winter-village', false], ['snowfall', false], ['osmanthus-moon', true]
		]);
		updateDecorationRules(current => [current[2], current[0]]);
		expect(readDecorationRules(localStorage).map(rule => rule.effect)).toEqual(['osmanthus-moon', 'winter-village']);
		updateDecorationRules(() => []);
		expect(readDecorationRules(localStorage)).toEqual([]);
		localStorage.removeItem(decorationStorageKey);
		localStorage.setItem(v1, '[]');
		expect(readDecorationRules(localStorage)).toEqual([]);
	} finally { stop(); }
});

it('keeps the one-day Labour and National Day windows in a customized v1 list', () => {
	localStorage.setItem(v1, JSON.stringify([previousDefaults[1], previousDefaults[4]]));
	const migrated = readDecorationRules(localStorage);
	expect(activeOn(migrated, '2026-05-01T12:00')).toEqual(['harbour-shift']);
	expect(activeOn(migrated, '2026-05-02T12:00')).toEqual([]);
	expect(activeOn(migrated, '2026-10-01T12:00')).toEqual(['vermilion-tower']);
	expect(activeOn(migrated, '2026-10-02T12:00')).toEqual([]);
});

it.each([false, true])('retains v1 choices through a build missing festivals (snow installed: %s)', async snowInstalled => {
	vi.resetModules();
	vi.doMock('../../../../../frontend/src/lib/ui/decorationPacks/festivals', () => ({ default: [] }));
	if (!snowInstalled) vi.doMock('../../../../../frontend/src/lib/ui/decorationPacks/snow', () => ({ default: [] }));
	try {
		const reduced = await import('../../../../../frontend/src/lib/ui/decorationPreferences');
		localStorage.setItem(v1, JSON.stringify([previousDefaults[1], { ...previousDefaults[5], enabled: false }]));
		const stop = reduced.initDecorationPreferences();
		try {
			expect(reduced.decorationSnapshot().map(rule => [rule.effect, rule.enabled])).toEqual(snowInstalled ? [['snowfall', false]] : []);
			reduced.updateDecorationRules(current => [...current]); // Edit another preference while a pack is absent.
			const restored = readDecorationRules(localStorage);
			expect(restored.map(rule => [rule.effect, rule.enabled])).toEqual([
				['harbour-shift', true], ['winter-village', false], ['snowfall', false]
			]);
			expect(activeOn(restored, '2026-05-02T12:00')).toEqual([]);
		} finally { stop(); }
		localStorage.removeItem(decorationStorageKey);
		localStorage.setItem(v1, JSON.stringify(previousDefaults));
		const stopStock = reduced.initDecorationPreferences();
		try {
			const restored = readDecorationRules(localStorage);
			expect(restored).toHaveLength(43);
			expect(activeOn(restored, '2026-05-02T12:00')).toEqual(['harbour-shift', 'spring-blossoms']);
		} finally { stopStock(); }
	} finally {
		vi.doUnmock('../../../../../frontend/src/lib/ui/decorationPacks/festivals');
		vi.doUnmock('../../../../../frontend/src/lib/ui/decorationPacks/snow');
		vi.resetModules();
	}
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
