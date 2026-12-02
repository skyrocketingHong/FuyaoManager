// Adapted from robot-platform/libraries/core/calendarInterval.ts (accea6b0).
import { LunarDay, SolarDay, SolarTerm } from 'tyme4ts';
import { Temporal, type TemporalTypes } from './temporal';

export type CalendarInterval = {
	mode: 'calendar';
	calendar: 'gregorian' | 'lunar';
	/** Civil date in the selected calendar. L denotes a leap month, e.g. 2025-06L-01. */
	start: string;
	/** Number of civil dates spanned, including the start date. */
	days: number;
	repeat: 'once' | 'daily' | 'weekly' | 'yearly';
	/** Maximum actual occurrences, including the first. Omit for unlimited recurrence. */
	count?: number;
	startTime?: string;
	/** Exclusive time on the last date. Omission includes that entire date. */
	endTime?: string;
};

export const calendarYearLimits = { min: 1901, max: 2100 } as const;
const datePattern = /^(\d{4})-(?:(\d{2})(L?)-(\d{2})|(qingming|eve))$/;
const clockTime = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

export function newCalendarInterval(today = Temporal.Now.plainDateISO()): CalendarInterval {
	return { mode: 'calendar', calendar: 'gregorian', start: today.toString(), days: 1, repeat: 'once' };
}

function between(value: unknown, min: number, max: number): value is number {
	return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

function fromSolar(solar: SolarDay) {
	return Temporal.PlainDate.from({ year: solar.getYear(), month: solar.getMonth(), day: solar.getDay() });
}

export function toLunarDateText(date: TemporalTypes.PlainDate): string {
	const lunar = SolarDay.fromYmd(date.year, date.month, date.day).getLunarDay();
	const month = lunar.getMonth();
	return `${lunar.getYear()}-${String(Math.abs(month)).padStart(2, '0')}${month < 0 ? 'L' : ''}-${String(lunar.getDay()).padStart(2, '0')}`;
}

/** Resolve one anniversary in its source calendar, skipping nonexistent days and leap months. */
export function calendarStartDate(calendar: CalendarInterval['calendar'], start: string, year?: number): TemporalTypes.PlainDate | undefined {
	const match = datePattern.exec(start);
	if (!match) return;
	const [, anchorYear, month, leap, day, special] = match;
	const targetYear = year ?? Number(anchorYear);
	if (!between(targetYear, 1, 9999)) return;
	if ((calendar === 'lunar' || special) && !between(targetYear, calendarYearLimits.min, calendarYearLimits.max)) return;
	try {
		if (calendar === 'gregorian') {
			if (special === 'qingming') return fromSolar(SolarTerm.fromName(targetYear, '清明').getSolarDay());
			if (special || leap) return;
			return Temporal.PlainDate.from({ year: targetYear, month: Number(month), day: Number(day) }, { overflow: 'reject' });
		}
		if (special === 'eve') return fromSolar(LunarDay.fromYmd(targetYear + 1, 1, 1).getSolarDay()).subtract({ days: 1 });
		if (special) return;
		return fromSolar(LunarDay.fromYmd(targetYear, (leap ? -1 : 1) * Number(month), Number(day)).getSolarDay());
	} catch {
		return;
	}
}

export function normalizeCalendarInterval(value: unknown): CalendarInterval | undefined {
	if (!value || typeof value !== 'object') return;
	const { mode, calendar, start, days, repeat, count, startTime, endTime } = value as Record<string, unknown>;
	if (mode !== 'calendar' || (calendar !== 'gregorian' && calendar !== 'lunar') ||
		typeof start !== 'string' || !calendarStartDate(calendar, start) || !between(days, 1, 366) ||
		(repeat !== 'once' && repeat !== 'daily' && repeat !== 'weekly' && repeat !== 'yearly') ||
		(count !== undefined && (!between(count, 1, 9999) || repeat === 'once' && count !== 1)) ||
		(startTime !== undefined && (typeof startTime !== 'string' || !clockTime.test(startTime))) ||
		(endTime !== undefined && (typeof endTime !== 'string' || !clockTime.test(endTime))) ||
		(days === 1 && endTime !== undefined && endTime <= (startTime ?? '00:00'))) return;
	return { mode, calendar, start, days, repeat, ...(count === undefined ? {} : { count }),
		...(startTime === undefined ? {} : { startTime }), ...(endTime === undefined ? {} : { endTime }) };
}

function includesTime(rule: CalendarInterval, start: TemporalTypes.PlainDate, now: TemporalTypes.PlainDateTime): boolean {
	const last = start.add({ days: rule.days - 1 });
	const end = rule.endTime ? last.toPlainDateTime(rule.endTime) : last.add({ days: 1 }).toPlainDateTime();
	return Temporal.PlainDateTime.compare(now, start.toPlainDateTime(rule.startTime)) >= 0 &&
		Temporal.PlainDateTime.compare(now, end) < 0;
}

function withinAnnualCount(rule: CalendarInterval, firstYear: number, year: number): boolean {
	if (!rule.count || year - firstYear < rule.count) return true;
	if (rule.calendar === 'gregorian') {
		if (!rule.start.endsWith('-02-29')) return false;
		const leapYearsThrough = (y: number) => Math.floor(y / 4) - Math.floor(y / 100) + Math.floor(y / 400);
		return leapYearsThrough(year) - leapYearsThrough(firstYear - 1) <= rule.count;
	}
	if (!rule.start.includes('L-') && !rule.start.endsWith('-30')) return false;
	let occurrences = 0;
	for (let candidate = firstYear; candidate <= year; candidate++) {
		if (calendarStartDate(rule.calendar, rule.start, candidate) && ++occurrences > rule.count) return false;
	}
	return true;
}

/** Match a local wall-clock time; callers choose the time zone before invoking this function. */
export function matchesCalendarInterval(rule: CalendarInterval, now = Temporal.Now.plainDateTimeISO()): boolean {
	const first = calendarStartDate(rule.calendar, rule.start);
	if (!first || Temporal.PlainDate.compare(now.toPlainDate(), first) < 0) return false;
	if (rule.repeat === 'once') return includesTime(rule, first, now);
	if (rule.repeat === 'yearly') {
		const firstYear = Number(rule.start.slice(0, 4));
		// A lunar year-end can start in the following Gregorian year; an interval can then span another year.
		for (let year = now.year; year >= Math.max(firstYear, now.year - 2); year--) {
			const start = calendarStartDate(rule.calendar, rule.start, year);
			if (start && includesTime(rule, start, now) && withinAnnualCount(rule, firstYear, year)) return true;
		}
		return false;
	}
	const step = rule.repeat === 'weekly' ? 7 : 1;
	const elapsed = first.until(now.toPlainDate()).days;
	const index = Math.min(Math.floor(elapsed / step), rule.count === undefined ? Infinity : rule.count - 1);
	const latest = first.add({ days: step * index });
	if (includesTime(rule, latest, now)) return true;
	// An earlier occurrence may still be running before today's start time.
	return index > 0 && rule.days > step && includesTime(rule, latest.subtract({ days: step }), now);
}
