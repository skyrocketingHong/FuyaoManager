// @vitest-environment jsdom
import { useState } from 'react';
import { App, ConfigProvider } from 'antd';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { CalendarIntervalEditor } from '../../../../../frontend/src/components/CalendarIntervalEditor';
import { calendarStartDate, type CalendarInterval } from '../../../../../frontend/src/lib/time/calendarInterval';
import DecorationSettings from '../../../../../frontend/src/pages/appearance/DecorationSettings';
import { setLocale } from '../../../../../frontend/src/lib/i18n/index';
import { decorationEffects } from '../../../../../frontend/src/lib/ui/decorationCatalog';
import { decorationSnapshot, decorationStorageKey, updateDecorationRules } from '../../../../../frontend/src/lib/ui/decorationPreferences';

beforeEach(() => {
	setLocale('en-US');
	updateDecorationRules(() => []);
});

afterEach(() => {
	cleanup();
	localStorage.removeItem(decorationStorageKey);
});

function mount(effects = decorationEffects) {
	const router = createMemoryRouter([{ path: '/', element: <DecorationSettings effects={effects} /> }]);
	return render(<ConfigProvider theme={{ token: { motion: false } }}>
		<App><RouterProvider router={router} /></App>
	</ConfigProvider>);
}

async function choose(dialog: HTMLElement, label: string, option: string) {
	fireEvent.mouseDown(within(dialog).getByRole('combobox', { name: label }));
	fireEvent.click(await screen.findByRole('option', { name: option }));
}

it('hides the whole scheduling panel when there are no available effects', () => {
	updateDecorationRules(() => [{ id: 'saved', enabled: true, effect: 'snowfall', schedule: { mode: 'always' } }]);
	mount([]);
	expect(screen.queryByText('Decoration schedule')).toBeNull();
	expect(screen.queryByRole('button')).toBeNull();
	expect(decorationSnapshot()).toHaveLength(1);
});

it('edits an effect’s festival preset into a leap-month interval and saves through the schedule table', async () => {
	mount(decorationEffects.filter(effect => effect.id === 'fireworks'));
	fireEvent.click(screen.getByRole('button', { name: 'Add rule' }));
	const dialog = await screen.findByRole('dialog', { name: 'Add rule' });
	await choose(dialog, 'Schedule', 'Spring Festival');
	const input = (name: string) => within(dialog).getByLabelText(name) as HTMLInputElement;
	expect(input('Lunar year').value).toBe('2020');
	expect(input('Duration in days (including the first)').value).toBe('3');
	fireEvent.change(input('Lunar year'), { target: { value: '2025' } });
	await choose(dialog, 'Lunar month', 'Leap Month 6');
	await choose(dialog, 'Lunar day', 'Day 3');
	await choose(dialog, 'Repeat', 'Weekly');
	fireEvent.change(input('Total occurrences (including the first)'), { target: { value: '2' } });
	fireEvent.change(input('Start time on first day (default midnight)'), { target: { value: '15:00' } });
	fireEvent.change(input('End time on last day (default end of day)'), { target: { value: '09:00' } });
	fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
	await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
	expect(decorationSnapshot()[0]).toMatchObject({
		enabled: true, effect: 'fireworks', schedule: { mode: 'calendar', calendar: 'lunar', start: '2025-06L-03',
			days: 3, repeat: 'weekly', count: 2, startTime: '15:00', endTime: '09:00' }
	});
	expect(screen.getByText(/Lunar 2025, Leap Month 6, Day 3/).textContent).toContain('Weekly');
}, 15000);

it('uses the same editor for Qingming and lunar year-end, including the final supported lunar year', async () => {
	function Editor() {
		const [value, setValue] = useState<CalendarInterval>({ mode: 'calendar', calendar: 'lunar', start: '2100-eve', days: 1, repeat: 'yearly' });
		return <CalendarIntervalEditor id="interval" value={value} onChange={setValue} />;
	}
	const { container } = render(<Editor />);
	await choose(container, 'Date type', 'Gregorian date');
	expect((screen.getByLabelText('Start date') as HTMLInputElement).value).toBe(calendarStartDate('lunar', '2100-eve')?.toString());
	await choose(container, 'Date type', 'Lunar date');
	expect((screen.getByLabelText('Lunar year') as HTMLInputElement).value).toBe('2100');
	await choose(container, 'Date type', 'Qingming solar term');
	fireEvent.change(screen.getByLabelText('Starting year'), { target: { value: '2024' } });
	await choose(container, 'Date type', 'Gregorian date');
	expect((screen.getByLabelText('Start date') as HTMLInputElement).value).toBe('2024-04-04');
});

it('focuses a conflicting end time and saves the corrected one-day rule', async () => {
	mount(decorationEffects.filter(effect => effect.id === 'snowfall'));
	fireEvent.click(screen.getByRole('button', { name: 'Add rule' }));
	const dialog = await screen.findByRole('dialog', { name: 'Add rule' });
	await choose(dialog, 'Schedule', 'Calendar interval');
	const end = within(dialog).getByLabelText('End time on last day (default end of day)');
	fireEvent.change(within(dialog).getByLabelText('Start time on first day (default midnight)'), { target: { value: '09:00' } });
	fireEvent.change(end, { target: { value: '08:00' } });
	const save = within(dialog).getByRole('button', { name: 'Save' });
	fireEvent.click(save);
	const message = await within(dialog).findByRole('alert');
	expect(message.textContent).toContain('end time must be later');
	expect(end.getAttribute('aria-describedby')).toBe(message.id);
	expect(document.activeElement).toBe(end);
	expect(decorationSnapshot()).toHaveLength(0);
	fireEvent.change(end, { target: { value: '10:00' } });
	fireEvent.click(save);
	await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
	expect(decorationSnapshot()[0].schedule).toMatchObject({ mode: 'calendar', days: 1, repeat: 'once', endTime: '10:00' });
}, 15000);
