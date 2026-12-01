// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ConfigProvider } from 'antd';
import DateTimeSettings from '../../../../../frontend/src/pages/appearance/DateTimeSettings';
import { setLocale } from '../../../../../frontend/src/lib/i18n/index';
import {
	dateTimeValue,
	formatTime,
	resetTimePreferences,
	setTimePreferences,
	timeSnapshot,
	timeStorageKey,
	wallTimeToUTC
} from '../../../../../frontend/src/lib/time/index';

afterEach(() => {
	cleanup();
	localStorage.removeItem(timeStorageKey);
	resetTimePreferences();
});

it('formats UTC instants in the selected timezone and preserves date-only values', () => {
	setTimePreferences({
		timezone: 'Asia/Shanghai',
		preset: 'custom',
		dateFormat: 'YYYY/MM/DD',
		dateTimeFormat: 'YYYY-MM-DDTHH:mm:ssZ'
	});
	expect(formatTime('2026-11-12T20:15:00Z')).toBe('2026-11-13T04:15:00+08:00');
	expect(formatTime('2026-11-12')).toBe('2026/11/12');
	expect(formatTime('2026-02-30')).toBe('2026-02-30');
	expect(wallTimeToUTC('2026-11-13', '04:15:00', '.123', 'Asia/Shanghai')).toBe(
		'2026-11-12T20:15:00.123Z'
	);
	expect(wallTimeToUTC('2026-03-08', '02:30:00', '', 'America/New_York')).toBeNull();
	expect(wallTimeToUTC('2026-11-01', '01:30', '.123456789', 'America/New_York')).toBe(
		'2026-11-01T05:30:00.123456789Z'
	);
});

it('keeps saved pattern tokens, bracket literals and date-only noon', () => {
	setTimePreferences({
		timezone: 'Asia/Shanghai',
		preset: 'custom',
		dateFormat: 'dddd MMMM Do [at] HH:mm Z',
		dateTimeFormat: 'ddd, MMM D YY [at] h:mm:ss.SSS A ZZ [Q]Q'
	});
	expect(formatTime('2026-09-08')).toBe('Tuesday September 8th at 12:00 +00:00');
	expect(formatTime('2026-09-08T13:45:00.123456789Z')).toBe('Tue, Sep 8 26 at 9:45:00.123 PM +0800 Q3');
	expect(formatTime('2026-09-08T05:14:00-04:00')).toBe('Tue, Sep 8 26 at 5:14:00.000 PM +0800 Q3');
	expect(dateTimeValue('2026-09-08T13:45:00.123456789Z')?.microsecond).toBe(456);
});

it('formats week numbers and epoch tokens from the same zoned instant', () => {
	setTimePreferences({ timezone: 'Asia/Shanghai', dateTimeFormat: 'gggg w ww wo [X/x] X x' });
	expect(formatTime('2026-12-31T12:00:00.123Z')).toBe('2027 1 01 1st X/x 1798718400 1798718400123');
});

it('saves a custom pattern from the display settings', async () => {
	setLocale('en-US');
	render(
		<ConfigProvider theme={{ token: { motion: false } }}>
			<DateTimeSettings />
		</ConfigProvider>
	);
	fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Date format' }));
	fireEvent.click(
		await screen.findByText('Custom', { selector: '.ant-select-item-option-content' })
	);
	const input = screen.getByLabelText('Date and time pattern');
	fireEvent.change(input, { target: { value: 'YYYY/MM/DD HH:mm Z' } });
	fireEvent.keyDown(input, { key: 'Enter', keyCode: 229 });
	expect(timeSnapshot().dateTimeFormat).not.toBe('YYYY/MM/DD HH:mm Z');
	fireEvent.keyUp(input, { key: 'Enter', keyCode: 229 });
	fireEvent.keyDown(input, { key: 'Enter', keyCode: 13 });
	await waitFor(() => expect(timeSnapshot().dateTimeFormat).toBe('YYYY/MM/DD HH:mm Z'));
	expect(screen.getByText(formatTime('2026-09-08T13:45:00Z'), { selector: 'time' })).toBeDefined();
	expect(JSON.parse(localStorage.getItem(timeStorageKey)!).preset).toBe('custom');
});
