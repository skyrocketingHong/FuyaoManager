import { expect, it } from 'vitest';
import {
	calendarStartDate, matchesCalendarInterval, normalizeCalendarInterval, toLunarDateText, type CalendarInterval
} from '../../../../../frontend/src/lib/time/calendarInterval';
import { Temporal } from '../../../../../frontend/src/lib/time/temporal';

const base: CalendarInterval = { mode: 'calendar', calendar: 'gregorian', start: '2024-12-31', days: 1, repeat: 'once' };
const matches = (changes: Partial<CalendarInterval>, time: string) =>
	matchesCalendarInterval({ ...base, ...changes }, Temporal.PlainDateTime.from(time));

it('validates civil dates, calendars, clock bounds and recurrence limits', () => {
	for (const fields of [
		{ start: '2023-02-29' }, { start: '0000-01-01' }, { start: '2025-06L-01' }, { start: '2025-eve' },
		{ calendar: 'lunar', start: '2024-06L-01' }, { calendar: 'lunar', start: '2024-qingming' },
		{ days: 0 }, { days: 367 }, { days: 1.5 }, { repeat: 'monthly' }, { repeat: 'daily', count: 0 },
		{ count: 2 }, { startTime: '24:00' }, { endTime: '00:00' }, { startTime: '09:00', endTime: '09:00' }
	]) expect(normalizeCalendarInterval({ ...base, ...fields })).toBeUndefined();
	expect(normalizeCalendarInterval(base)).toEqual(base);
	expect(matches({}, '2024-12-31T23:59:59.999')).toBe(true);
	expect(matches({}, '2025-01-01T00:00')).toBe(false);
});

it('counts actual anniversaries, skipping absent leap months and missing leap days', () => {
	const leapDay = { start: '2024-02-29', repeat: 'yearly', count: 2 } as const;
	expect(matches(leapDay, '2025-02-28T12:00')).toBe(false);
	expect(matches(leapDay, '2028-02-29T12:00')).toBe(true);
	expect(matches(leapDay, '2032-02-29T12:00')).toBe(false);
	const leapMonth = { calendar: 'lunar', start: '2025-06L-01', repeat: 'yearly', count: 2 } as const;
	const anniversary = (year: number) => calendarStartDate('lunar', leapMonth.start, year)!.toString() + 'T00:00';
	expect(matches(leapMonth, '2025-06-25T00:00')).toBe(false);
	expect(matches(leapMonth, '2025-07-25T00:00')).toBe(true);
	expect(matches(leapMonth, anniversary(2036))).toBe(true);
	expect(matches(leapMonth, anniversary(2055))).toBe(false);
	expect(toLunarDateText(Temporal.PlainDate.from('2025-07-25'))).toBe('2025-06L-01');
});

it('matches Qingming and the last lunar day using the calendar for each year', () => {
	for (const [calendar, start, dates] of [
		['gregorian', '2020-qingming', ['2024-04-04', '2026-04-05', '2027-04-05']],
		['lunar', '2020-eve', ['2024-02-09', '2025-01-28', '2026-02-16', '2027-02-05']]
	] as const) {
		for (const date of dates) {
			expect(matches({ calendar, start, repeat: 'yearly' }, date + 'T12:00')).toBe(true);
			expect(matches({ calendar, start, repeat: 'yearly' }, Temporal.PlainDate.from(date).add({ days: 1 }).toString() + 'T00:00')).toBe(false);
		}
	}
});

it('retains overlapping daily and weekly occurrences until the exclusive end of the last interval', () => {
	const daily = { repeat: 'daily', startTime: '20:00', days: 3, endTime: '06:00', count: 2 } as const;
	expect(matches(daily, '2024-12-31T19:59')).toBe(false);
	expect(matches(daily, '2024-12-31T20:00')).toBe(true);
	expect(matches(daily, '2025-01-01T16:00')).toBe(true);
	expect(matches(daily, '2025-01-03T05:59')).toBe(true);
	expect(matches(daily, '2025-01-03T06:00')).toBe(false);
	const weekly = { repeat: 'weekly', days: 2, count: 2 } as const;
	expect(matches(weekly, '2025-01-02T12:00')).toBe(false);
	expect(matches(weekly, '2025-01-08T23:59')).toBe(true);
	expect(matches(weekly, '2025-01-14T00:00')).toBe(false);
});
