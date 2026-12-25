// @vitest-environment jsdom
import { useState } from 'react';
import { App, ConfigProvider } from 'antd';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CalendarIntervalEditor } from 'manager-ui/forms';
import { calendarStartDate, type CalendarInterval } from 'fuyao-decorations/calendar';
import DecorationSettings from '../../../../../frontend/src/pages/appearance/DecorationSettings';
import { setLocale } from '../../../../../frontend/src/lib/i18n/index';
import { allPresetRules, decorationEffects, holidayRules } from '../../../../../frontend/src/lib/ui/decorationCatalog';
import {
	decorationSnapshot, decorationState, decorationStorageKey, readDecorationRules, updateDecorationDisplay, updateDecorationRules
} from '../../../../../frontend/src/lib/ui/decorationPreferences';

beforeEach(() => {
	vi.stubEnv('NODE_ENV', 'development');
	setLocale('en-US');
	updateDecorationRules(() => []);
	updateDecorationDisplay({ scheduleEnabled: true, manualEnabled: false, manualItems: [] });
});

afterEach(() => {
	cleanup();
	vi.unstubAllEnvs();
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

it('resets custom and hidden defaults to the default schedule only after confirmation', async () => {
	const custom = { id: 'custom-only', effect: 'snowfall', enabled: true, schedule: { mode: 'always' } } as const;
	updateDecorationRules(() => [custom, ...holidayRules.slice(2).reverse()]);
	mount();

	fireEvent.click(screen.getByRole('button', { name: 'Reset schedule' }));
	const cancelDialog = await screen.findByRole('dialog', { name: 'Reset to default decoration schedule?' });
	fireEvent.click(within(cancelDialog).getByRole('button', { name: 'Cancel' }));
	await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
	expect(decorationSnapshot()[0]).toMatchObject({ id: 'custom-only' });
	expect(readDecorationRules(localStorage)[0]).toMatchObject({ id: 'custom-only' });

	fireEvent.click(screen.getByRole('button', { name: 'Reset schedule' }));
	const confirmDialog = await screen.findByRole('dialog', { name: 'Reset to default decoration schedule?' });
	fireEvent.click(within(confirmDialog).getByRole('button', { name: 'Reset schedule' }));
	await waitFor(() => expect(decorationSnapshot()).toEqual(holidayRules));
	await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
	expect(readDecorationRules(localStorage)).toEqual(holidayRules);
});

it('hides the whole scheduling panel when there are no available effects', () => {
	updateDecorationRules(() => [{ id: 'saved', enabled: true, effect: 'snowfall', schedule: { mode: 'always' } }]);
	mount([]);
	expect(screen.queryByText('Decoration schedule')).toBeNull();
	expect(screen.queryByRole('button')).toBeNull();
	expect(decorationSnapshot()).toHaveLength(1);
});

it('shows each active layer once in the calendar and refreshes the selected day and its hours after editing', () => {
	const first = { id: 'layer-a', effect: 'snowfall', enabled: true, schedule: { mode: 'always' } } as const;
	const second = { ...first, id: 'layer-b', effect: 'lantern-court' };
	updateDecorationRules(() => [first, second, { ...first, id: 'duplicate' }]);
	const { container } = mount();
	const texts = (selector: string) => Array.from(container.querySelectorAll(selector), item => item.textContent);
	const names = () => texts('.fuyao-calendar-detail .fuyao-calendar-entry-name > span:first-child');
	const times = () => texts('.fuyao-calendar-detail .fuyao-calendar-time');
	expect(screen.queryByRole('heading', { name: 'Active now' })).toBeNull();
	expect(screen.getAllByText('Active now')).toHaveLength(2);
	const initial = names();
	expect(initial).toEqual(['Snowfall', 'Silk lantern court']);
	expect(times()).toEqual(['All day', 'All day']);
	fireEvent.click(screen.getByRole('button', { name: 'Next month' }));
	const day = container.querySelector<HTMLButtonElement>('.fuyao-calendar-grid button[data-day]')!;
	fireEvent.click(day);
	expect(names()).toEqual(initial);
	expect(screen.queryByText('Active now')).toBeNull();
	const month = container.querySelector('.fuyao-calendar-month')!.textContent;
	act(() => updateDecorationRules(() => [{ ...second, schedule: { mode: 'daily', start: '19:30', end: '21:45' } }, first]));
	expect(names()).toEqual([...initial].reverse());
	expect(times()).toEqual(['19:30–21:45', 'All day']);
	expect(container.querySelector('.fuyao-calendar-month')!.textContent).toBe(month);
});

it('offers effect-specific winter above general rules and preserves the existing layer order', async () => {
	mount(decorationEffects.filter(effect => effect.id === 'snowfall'));
	fireEvent.click(screen.getByRole('button', { name: 'Add rule' }));
	const dialog = await screen.findByRole('dialog', { name: 'Add rule' });
	fireEvent.mouseDown(within(dialog).getByRole('combobox', { name: 'Schedule' }));
	const list = await screen.findByRole('listbox');
	const presets = within(list).getByText('Effect presets');
	const general = within(list).getByText('General rules');
	expect(presets.compareDocumentPosition(general) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
	fireEvent.click(within(list).getByRole('option', { name: 'Winter' }));
	fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
	await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
	expect(decorationSnapshot().map(rule => rule.schedule)).toEqual([{ mode: 'period', period: 'winter' }]);
	expect(screen.queryByText('Layer order')).toBeNull();
});

it('chooses a solar term from the general rules and stores its ID', async () => {
	mount(decorationEffects.filter(effect => effect.id === 'snowfall'));
	fireEvent.click(screen.getByRole('button', { name: 'Add rule' }));
	const dialog = await screen.findByRole('dialog', { name: 'Add rule' });
	await choose(dialog, 'Schedule', 'Annual solar term');
	await choose(dialog, 'Solar term', 'Winter Solstice');
	fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
	await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
	expect(readDecorationRules(localStorage)[0].schedule).toEqual({ mode: 'solar-term', term: 'dongzhi' });
});

it('uses the same layer handle for position selection and dragging, suppressing the click after a drop', async () => {
	const initial = [holidayRules[0], holidayRules[4]];
	updateDecorationRules(() => initial);
	mount();
	fireEvent.click(screen.getByRole('button', { name: 'Show rules' }));
	const [first, second] = initial;
	const handle = screen.getByRole('button', { name: /^Reorder .*, position 1 of 2$/ });
	fireEvent.click(handle);
	fireEvent.click(await screen.findByRole('menuitem', { name: 'Move to position 2' }));
	expect(readDecorationRules(localStorage)).toEqual([second, first]);
	await waitFor(() => expect(handle.getAttribute('aria-expanded')).toBe('false'));
	const rows = handle.closest('tbody')!.querySelectorAll('tr.reorder-item');
	rows.forEach((row, i) => { row.getBoundingClientRect = () => new DOMRect(0, i * 48, 500, 40); });
	const captured = new Set<number>();
	Object.assign(handle, {
		setPointerCapture: (id: number) => captured.add(id), hasPointerCapture: (id: number) => captured.has(id),
		releasePointerCapture: (id: number) => captured.delete(id)
	});
	const pointer = { pointerId: 5, isPrimary: true, button: 0, pointerType: 'touch' };
	fireEvent.pointerDown(handle, { ...pointer, clientY: 68 });
	fireEvent.pointerMove(handle, { ...pointer, clientY: 20 });
	fireEvent.pointerUp(handle, { ...pointer, clientY: 20 });
	fireEvent.click(handle);
	expect(readDecorationRules(localStorage)).toEqual(initial);
	expect(handle.getAttribute('aria-expanded')).toBe('false');
	expect(screen.queryByRole('menuitem')).toBeNull();
	handle.closest('tbody')!.querySelectorAll('tr.reorder-item').forEach((row, i) => {
		row.getBoundingClientRect = () => new DOMRect(0, i * 48, 500, 40);
	});
	fireEvent.keyDown(handle, { key: ' ' });
	fireEvent.keyDown(handle, { key: 'ArrowDown' });
	fireEvent.keyDown(handle, { key: 'Enter' });
	expect(readDecorationRules(localStorage)).toEqual([second, first]);
});

it('combines filters without changing rule order and edits the original row', async () => {
	const selected = { id: 'selected', effect: 'snowfall', enabled: true,
		schedule: { mode: 'calendar', calendar: 'gregorian', repeat: 'daily', days: 1, startTime: '08:30', endTime: '09:00' } } as const;
	const initial = [
		{ ...selected, id: 'lantern', effect: 'lantern-court' },
		{ ...selected, id: 'weekly', schedule: { ...selected.schedule, repeat: 'weekly' as const, start: '2' } },
		{ ...selected, id: 'disabled', enabled: false },
		selected,
		{ ...selected, id: 'evening', schedule: { ...selected.schedule, startTime: '20:00', endTime: '21:00' } }
	];
	updateDecorationRules(() => initial);
	const { container } = mount();
	const scheduleTable = () => container.querySelector('.decoration-schedule-panel table');
	const disclosure = screen.getByRole('button', { name: 'Show rules' });
	expect(disclosure.getAttribute('aria-expanded')).toBe('false');
	expect(scheduleTable()).toBeNull();
	fireEvent.click(disclosure);
	const filters = screen.getByRole('group', { name: 'Schedule filters' });
	expect(document.getElementById(disclosure.getAttribute('aria-controls')!)?.contains(filters)).toBe(true);
	fireEvent.change(within(filters).getByRole('textbox', { name: 'Search rules' }), { target: { value: '08:30' } });
	await choose(filters, 'Status', 'Enabled');
	await choose(filters, 'Effect', 'Snowfall');
	await choose(filters, 'Schedule type', 'Daily');
	expect(screen.getByText('Showing 1 of 5 rules')).toBeTruthy();
	expect(within(container.querySelector('.decoration-schedule-panel')!).queryByRole('button', { name: /^Reorder / })).toBeNull();
	fireEvent.click(disclosure);
	expect(scheduleTable()).toBeNull();
	fireEvent.click(disclosure);
	expect(screen.getByText('Showing 1 of 5 rules')).toBeTruthy();

	const edit = screen.getByRole('button', { name: 'Edit rule 4' });
	edit.focus();
	fireEvent.click(edit);
	const dialog = await screen.findByRole('dialog', { name: 'Edit rule' });
	await choose(dialog, 'Schedule', 'Always');
	fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
	await screen.findByText('No rules match these filters');
	await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
	await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Search rules' })));
	expect(decorationSnapshot().map(rule => rule.id)).toEqual(initial.map(rule => rule.id));
	expect(decorationSnapshot()[3].schedule).toEqual({ mode: 'always' });
	expect(decorationSnapshot()[0].schedule).toEqual(initial[0].schedule);
	fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
	expect(screen.getByRole('button', { name: /^Reorder .*, position 1 of 5$/ })).toBeTruthy();
}, 15000);

it('imports every missing preset once and keeps edited, disabled and reordered entries', async () => {
	const edited = { ...holidayRules[2], enabled: false, schedule: { mode: 'always' as const } };
	const winter = allPresetRules.find(rule => rule.id === 'preset:snowfall:winter')!;
	const customWinter = { ...winter, id: 'custom-winter' };
	const limited = { ...holidayRules[3], id: 'custom-limited', dateRange: { start: '2025-01-01', end: '2025-12-31' } };
	updateDecorationRules(() => [customWinter, limited, edited, holidayRules[0]]);
	mount();
	const button = screen.getByRole('button', { name: 'Import all presets' });
	fireEvent.click(button);
	expect(decorationSnapshot()).toEqual([customWinter, limited, edited, holidayRules[0],
		...allPresetRules.filter(rule => ![winter.id, edited.id, holidayRules[0].id].includes(rule.id))]);
	expect(decorationSnapshot()).toHaveLength(allPresetRules.length + 1);
	expect(button.hasAttribute('disabled')).toBe(true);
	expect(screen.queryByText('Layer order')).toBeNull();
	fireEvent.click(button);
	expect(decorationSnapshot()).toHaveLength(allPresetRules.length + 1);
	expect(readDecorationRules(localStorage)).toEqual(decorationSnapshot());
});

it('edits an effect’s festival preset into a leap-month interval and saves through the schedule table', async () => {
	mount(decorationEffects.filter(effect => effect.id === 'fireworks'));
	fireEvent.click(screen.getByRole('button', { name: 'Add rule' }));
	const dialog = await screen.findByRole('dialog', { name: 'Add rule' });
	await choose(dialog, 'Schedule', 'Spring Festival');
	const input = (name: string) => within(dialog).getByLabelText(name) as HTMLInputElement;
	expect(within(dialog).queryByLabelText('Lunar year')).toBeNull();
	expect(input('Duration in days (including the first)').value).toBe('3');
	await choose(dialog, 'Lunar month', 'Leap Month 6');
	await choose(dialog, 'Lunar day', 'Day 3');
	fireEvent.change(input('Total occurrences (including the first)'), { target: { value: '2' } });
	fireEvent.change(input('Count from'), { target: { value: '2025-01-01' } });
	fireEvent.change(input('Start time on first day (default midnight)'), { target: { value: '15:00' } });
	fireEvent.change(input('End time on last day (default end of day)'), { target: { value: '09:00' } });
	fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
	await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
	expect(decorationSnapshot()[0]).toMatchObject({
		enabled: true, effect: 'fireworks', schedule: { mode: 'calendar', calendar: 'lunar', start: '06L-03',
			days: 3, repeat: 'yearly', since: '2025-01-01', count: 2, startTime: '15:00', endTime: '09:00' }
	});
	expect(screen.getByText(/Lunar Leap Month 6, Day 3/).textContent).toContain('Yearly');
}, 15000);

it('saves a December daily time window without an anchor date and a monthly rule by day number', async () => {
	mount(decorationEffects.filter(effect => effect.id === 'snowfall'));
	for (const repeat of ['Whole month', 'Monthly']) {
		fireEvent.click(screen.getByRole('button', { name: 'Add rule' }));
		const dialog = await screen.findByRole('dialog', { name: 'Add rule' });
		await choose(dialog, 'Schedule', 'Calendar interval');
		await choose(dialog, 'Repeat', repeat);
		expect(within(dialog).queryByLabelText('Start date')).toBeNull();
		if (repeat === 'Whole month') {
			await choose(dialog, 'Restrict to month', 'December');
			fireEvent.change(within(dialog).getByLabelText('Start time on first day (default midnight)'), { target: { value: '08:30' } });
			fireEvent.change(within(dialog).getByLabelText('End time on last day (default end of day)'), { target: { value: '09:00' } });
		} else {
			await choose(dialog, 'Day of month', 'Day 15');
		}
		fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
		await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
	}
	expect(decorationSnapshot().map(rule => rule.schedule)).toEqual([
		{ mode: 'calendar', calendar: 'gregorian', days: 1, repeat: 'daily', month: 12, startTime: '08:30', endTime: '09:00' },
		{ mode: 'calendar', calendar: 'gregorian', days: 1, repeat: 'monthly', start: '15' }
	]);
}, 15000);

it('uses the same editor for Qingming and lunar year-end, including the final supported lunar year', async () => {
	function Editor() {
		const [value, setValue] = useState<CalendarInterval>({ mode: 'calendar', calendar: 'lunar', start: '2100-eve', days: 1, repeat: 'once' });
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


it('toggles manual and schedule display independently and adds, disables and removes manual items', async () => {
	const beforeRules = decorationSnapshot();
	mount();
	fireEvent.click(screen.getByRole('switch', { name: 'Manual display' }));
	expect(decorationState().manualEnabled).toBe(true);
	expect(decorationState().scheduleEnabled).toBe(true);

	fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Select a decoration to add' }));
	fireEvent.click(await screen.findByRole('option', { name: 'Snowfall' }));
	fireEvent.click(screen.getByRole('button', { name: 'Add decoration' }));
	await waitFor(() => expect(decorationState().manualItems).toHaveLength(1));
	expect(decorationState().manualItems[0]).toMatchObject({ effect: 'snowfall', enabled: true });
	expect(decorationSnapshot()).toEqual(beforeRules);

	fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Select a decoration to add' }));
	fireEvent.click(await screen.findByRole('option', { name: 'Summer Lotus Pond' }));
	fireEvent.click(screen.getByRole('button', { name: 'Add decoration' }));
	await waitFor(() => expect(decorationState().manualItems).toHaveLength(2));

	fireEvent.click(screen.getByRole('switch', { name: 'Enable manual decoration 1' }));
	expect(decorationState().manualItems[0].enabled).toBe(false);
	expect(decorationState().manualItems[1].enabled).toBe(true);

	fireEvent.click(screen.getByRole('button', { name: 'Remove manual decoration Snowfall' }));
	fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
	await waitFor(() => expect(decorationState().manualItems).toHaveLength(1));
	expect(decorationState().manualItems[0].effect).toBe('summer-pond');

	fireEvent.click(screen.getByRole('switch', { name: 'Schedule display' }));
	expect(decorationState().scheduleEnabled).toBe(false);
	expect(decorationState().manualEnabled).toBe(true);
}, 15000);
