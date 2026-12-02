// @vitest-environment jsdom
import { App, ConfigProvider } from 'antd';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, expect, it } from 'vitest';
import { usePlatformDecoration } from '../../../../../frontend/src/components/decoration/PlatformDecoration';
import DecorationSettings from '../../../../../frontend/src/pages/appearance/DecorationSettings';
import { setLocale } from '../../../../../frontend/src/lib/i18n/index';
import { appearanceStorageKey } from '../../../../../frontend/src/lib/theme/index';
import { Temporal } from '../../../../../frontend/src/lib/time/temporal';
import {
	decorationSnapshot, decorationStorageKey, initDecorationPreferences, readDecorationRules, updateDecorationRules
} from '../../../../../frontend/src/lib/ui/decorationPreferences';
import { normalizeDecorationSchedule, selectDecorationRule, type DecorationRule } from '../../../../../frontend/src/lib/ui/decorationSchedule';

const snowfall = new Set(['snowfall']);
const always: DecorationRule = { id: 'always', effect: 'snowfall', enabled: true, schedule: { mode: 'always' } };

afterEach(() => {
	cleanup();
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
	const match = (local: string) => selectDecorationRule(rules, snowfall, Temporal.PlainDateTime.from(local))?.id;
	expect(match('2026-12-31T22:00')).toBe('always');
	expect(match('2027-01-01T21:59:59.999')).toBe('always');
	expect(match('2027-01-01T22:00')).toBe('overnight');
	expect(match('2027-01-02T05:59:59.999')).toBe('overnight');
	expect(match('2027-01-02T06:00')).toBe('always');
	expect(match('2027-01-03T01:00')).toBe('always');
});

it('validates real calendar times and applies an annual holiday, winter, and a one-time range', () => {
	const match = (schedule: DecorationRule['schedule'], local: string) =>
		selectDecorationRule([{ ...always, schedule }], snowfall, Temporal.PlainDateTime.from(local))?.id;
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
	const effectOn = (date: string) => selectDecorationRule(defaults, effects, Temporal.PlainDateTime.from(date))?.effect;
	expect(effectOn('2025-10-06T12:00')).toBe('mid-autumn');
	expect(effectOn('2026-09-25T12:00')).toBe('mid-autumn');
	expect(effectOn('2026-09-24T12:00')).toBeUndefined();
	expect(effectOn('1995-10-09T12:00')).toBeUndefined(); // Leap eighth month
	expect(effectOn('2026-12-02T12:00')).toBeUndefined();
	expect(effectOn('2026-12-13T12:00')).toBe('memorial-day');
});

it('persists a migrated single rule independently from appearance settings and respects explicit deletion', () => {
	localStorage.setItem(appearanceStorageKey, JSON.stringify({ decoration: { effect: 'snowfall', schedule: { mode: 'always' } } }));
	const stop = initDecorationPreferences();
	try {
		expect(decorationSnapshot()).toEqual([{ ...always, id: 'legacy' }]);
		localStorage.setItem(appearanceStorageKey, '{"mode":"system"}');
		expect(readDecorationRules(localStorage)).toEqual([{ ...always, id: 'legacy' }]);
		updateDecorationRules(() => []);
		localStorage.setItem(appearanceStorageKey, JSON.stringify({ decoration: { effect: 'snowfall', schedule: { mode: 'always' } } }));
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
	const flakes = [...overlay.querySelectorAll<HTMLElement>('.snow-particle')];
	expect(overlay.getAttribute('aria-hidden')).toBe('true');
	expect(overlay.hasAttribute('inert')).toBe(true);
	expect(flakes).toHaveLength(24);
	expect(flakes.every((flake) => flake.children.length === 6)).toBe(true);
	expect(new Set(flakes.map((flake) => flake.getAttribute('style'))).size).toBeGreaterThan(1);
	const savedRules = localStorage.getItem(decorationStorageKey);
	fireEvent.click(screen.getByRole('button', { name: 'Pause Snowfall' }));
	expect(overlay.hasAttribute('data-paused')).toBe(true);
	fireEvent.click(screen.getByRole('button', { name: 'Resume Snowfall' }));
	expect(overlay.hasAttribute('data-paused')).toBe(false);
	expect(overlay.querySelector('.snow-particle')).toBe(flakes[0]);
	expect(localStorage.getItem(decorationStorageKey)).toBe(savedRules);
	fireEvent.click(screen.getByRole('switch', { name: 'Enable rule 1' }));
	await waitFor(() => expect(container.querySelector('.platform-decoration')).toBeNull());
});
