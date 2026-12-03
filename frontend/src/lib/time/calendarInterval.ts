// Shared recurrence semantics with robot-platform/libraries/core/calendarInterval.ts.
import { LunarDay, SolarDay, SolarTerm } from 'tyme4ts';
import { Temporal, type TemporalTypes } from './temporal';

export type CalendarInterval = {
	mode: 'calendar';
	calendar: 'gregorian' | 'lunar';
	/** Once: calendar date. Yearly: month-day or term. Monthly: day. Weekly: ISO weekday. Daily: omitted. */
	start?: string;
	days: number;
	repeat: 'once' | 'daily' | 'weekly' | 'monthly' | 'yearly';
	/** Include occurrences starting in this calendar month, including its lunar leap month. */
	month?: number;
	/** Inclusive Gregorian lower bound, independent of the recurrence pattern. Required for a finite series. */
	since?: string;
	count?: number;
	startTime?: string;
	/** Exclusive time on the last date. Omission includes that entire date. */
	endTime?: string;
};

export const calendarYearLimits = { min: 1901, max: 2100 } as const;
export const calendarFrequencies = ['once', 'daily', 'weekly', 'monthly', 'yearly'] as const;
const fullDate = /^(\d{4})-(.+)$/;
const anniversary = /^(0[1-9]|1[0-2])(L?)-(0[1-9]|[12]\d|3[01])$/;
const clockTime = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const isoDate = /^(?!0000)\d{4}-\d{2}-\d{2}$/;
const compare = Temporal.PlainDate.compare;
const pad = (n: number) => String(n).padStart(2, '0');

export function newCalendarInterval(today = Temporal.Now.plainDateISO()): CalendarInterval {
	return { mode: 'calendar', calendar: 'gregorian', start: today.toString(), days: 1, repeat: 'once' };
}

function between(value: unknown, min: number, max: number): value is number {
	return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

function fromSolar(solar: SolarDay) {
	return Temporal.PlainDate.from({ year: solar.getYear(), month: solar.getMonth(), day: solar.getDay() });
}

let cachedTermDate = 0;
let cachedTermName = '';

/** A term starts on day index zero; later days of the same term do not match. */
export function calendarSolarTermName({ year, month, day }: { year: number; month: number; day: number }): string {
	if (year < calendarYearLimits.min || year > calendarYearLimits.max) return '';
	const date = year * 10000 + month * 100 + day;
	if (date !== cachedTermDate) {
		const termDay = SolarDay.fromYmd(year, month, day).getTermDay();
		cachedTermName = termDay.getDayIndex() === 0 ? termDay.getSolarTerm().getName() : '';
		cachedTermDate = date;
	}
	return cachedTermName;
}

export function toLunarDateText(date: TemporalTypes.PlainDate): string {
	const lunar = SolarDay.fromYmd(date.year, date.month, date.day).getLunarDay();
	const month = lunar.getMonth();
	return `${lunar.getYear()}-${pad(Math.abs(month))}${month < 0 ? 'L' : ''}-${pad(lunar.getDay())}`;
}

/** Resolve one actual date in its source calendar; missing days and leap months do not roll over. */
export function calendarStartDate(calendar: CalendarInterval['calendar'], start?: string, year?: number): TemporalTypes.PlainDate | undefined {
	if (!start) return;
	const full = fullDate.exec(start);
	const pattern = full?.[2] ?? start;
	const targetYear = year ?? Number(full?.[1]);
	if (!between(targetYear, 1, 9999)) return;
	if ((calendar === 'lunar' || pattern === 'qingming') && !between(targetYear, calendarYearLimits.min, calendarYearLimits.max)) return;
	try {
		if (pattern === 'qingming' && calendar === 'gregorian') return fromSolar(SolarTerm.fromName(targetYear, '清明').getSolarDay());
		if (pattern === 'eve' && calendar === 'lunar') return fromSolar(LunarDay.fromYmd(targetYear + 1, 1, 1).getSolarDay()).subtract({ days: 1 });
		const parts = anniversary.exec(pattern);
		if (!parts) return;
		const [, month, leap, day] = parts;
		if (calendar === 'lunar') return fromSolar(LunarDay.fromYmd(targetYear, (leap ? -1 : 1) * Number(month), Number(day)).getSolarDay());
		if (!leap) return Temporal.PlainDate.from({ year: targetYear, month: Number(month), day: Number(day) }, { overflow: 'reject' });
	} catch { /* This date does not occur in the requested year. */ }
}

function validAnniversary(calendar: CalendarInterval['calendar'], start?: string) {
	if (!start) return false;
	if (calendar === 'gregorian') return !!calendarStartDate(calendar, start, 2000);
	if (start === 'eve') return true;
	const parts = anniversary.exec(start);
	if (!parts || Number(parts[3]) > 30) return false;
	if (!parts[2]) return true;
	for (let y = calendarYearLimits.min; y <= calendarYearLimits.max; y++)
		if (calendarStartDate(calendar, start, y)) return true;
	return false;
}

export function normalizeCalendarInterval(value: unknown, options: { preset?: boolean } = {}): CalendarInterval | undefined {
	if (!value || typeof value !== 'object') return;
	const { mode, calendar, days, repeat, count, startTime, endTime, month } = value as Record<string, unknown>;
	let { start, since } = value as Record<string, unknown>;
	if (mode !== 'calendar' || (calendar !== 'gregorian' && calendar !== 'lunar') ||
		!between(days, 1, 366) || !calendarFrequencies.some(frequency => frequency === repeat) ||
		(start !== undefined && typeof start !== 'string') ||
		(month !== undefined && (!between(month, 1, 12) || repeat === 'yearly' || repeat === 'once')) ||
		(count !== undefined && (!between(count, 1, 9999) || repeat === 'once' && count !== 1)) ||
		(startTime !== undefined && (typeof startTime !== 'string' || !clockTime.test(startTime))) ||
		(endTime !== undefined && (typeof endTime !== 'string' || !clockTime.test(endTime))) ||
		(days === 1 && endTime !== undefined && endTime <= (startTime ?? '00:00'))) return;
	const legacy = typeof start === 'string' && fullDate.exec(start);
	if (legacy && repeat !== 'once') {
		const first = calendarStartDate(calendar, start as string);
		if (!first || since !== undefined || month !== undefined || repeat === 'monthly') return;
		if (!options.preset || count !== undefined) since = first.toString();
		start = repeat === 'daily' ? undefined : repeat === 'weekly' ? String(first.dayOfWeek) : legacy[2];
	}
	if (since !== undefined && (typeof since !== 'string' || !isoDate.test(since) || !calendarStartDate('gregorian', since) || repeat === 'once')) return;
	if (count !== undefined && repeat !== 'once' && !since) return;
	const anchor = start as string | undefined;
	switch (repeat) {
		case 'once': if (!calendarStartDate(calendar, anchor)) return; break;
		case 'yearly': if (!validAnniversary(calendar, anchor)) return; break;
		case 'monthly': if (!anchor || !/^\d{2}$/.test(anchor) || !between(Number(anchor), 1, calendar === 'lunar' ? 30 : 31)) return; break;
		case 'weekly': if (!anchor || !/^[1-7]$/.test(anchor)) return; break;
		case 'daily': if (anchor !== undefined) return; break;
		default: return;
	}
	return { mode, calendar, ...(anchor === undefined ? {} : { start: anchor }), days, repeat,
		...(month === undefined ? {} : { month }), ...(since === undefined ? {} : { since: since as string }),
		...(count === undefined || repeat === 'once' ? {} : { count }),
		...(startTime === undefined ? {} : { startTime }), ...(endTime === undefined ? {} : { endTime }) };
}

function includesTime(rule: CalendarInterval, start: TemporalTypes.PlainDate, now: TemporalTypes.PlainDateTime): boolean {
	const last = start.add({ days: rule.days - 1 });
	const end = rule.endTime ? last.toPlainDateTime(rule.endTime) : last.add({ days: 1 }).toPlainDateTime();
	return Temporal.PlainDateTime.compare(now, start.toPlainDateTime(rule.startTime)) >= 0 && Temporal.PlainDateTime.compare(now, end) < 0;
}

function yearlyMatches(rule: CalendarInterval, now: TemporalTypes.PlainDateTime, since?: TemporalTypes.PlainDate) {
	for (let year = now.year; year >= now.year - 2; year--) {
		const occurrence = calendarStartDate(rule.calendar, rule.start, year);
		if (!occurrence || since && compare(occurrence, since) < 0 || !includesTime(rule, occurrence, now)) continue;
		if (!rule.count || !since || year - since.year + 2 <= rule.count) return true;
		const firstYear = Math.max(rule.calendar === 'lunar' || rule.start === 'qingming' ? calendarYearLimits.min : 1, since.year - 1);
		let count = 0;
		for (let y = firstYear; y <= year && count <= rule.count; y++) {
			const date = calendarStartDate(rule.calendar, rule.start, y);
			if (date && compare(date, since) >= 0) count++;
		}
		if (count <= rule.count) return true;
	}
	return false;
}

/** Visit spans of eligible starts spaced one or seven days apart, including individual monthly starts. */
function visitStarts(rule: CalendarInterval, from: TemporalTypes.PlainDate, to: TemporalTypes.PlainDate,
	visit: (first: TemporalTypes.PlainDate, step: number, count: number) => boolean): boolean {
	const inMonths = !!rule.month || rule.repeat === 'monthly';
	const lunar = inMonths && rule.calendar === 'lunar';
	if (lunar) {
		const min = calendarStartDate('lunar', '01-01', calendarYearLimits.min)!;
		const max = calendarStartDate('lunar', 'eve', calendarYearLimits.max)!;
		if (compare(from, min) < 0) from = min;
		if (compare(to, max) > 0) to = max;
	}
	for (let cursor = from; compare(cursor, to) <= 0;) {
		let month = cursor.month, day = cursor.day, length = cursor.daysInMonth;
		if (lunar) {
			const date = SolarDay.fromYmd(cursor.year, cursor.month, cursor.day).getLunarDay();
			month = Math.abs(date.getMonth()); day = date.getDay(); length = date.getLunarMonth().getDayCount();
		}
		if (inMonths && rule.month && month !== rule.month && !lunar) {
			cursor = Temporal.PlainDate.from({ year: cursor.year + Number(month > rule.month), month: rule.month, day: 1 });
			continue;
		}
		const spanEnd = inMonths ? cursor.add({ days: length - day }) : to;
		const end = compare(spanEnd, to) <= 0 ? spanEnd : to;
		if (!rule.month || month === rule.month) {
			const step = rule.repeat === 'weekly' ? 7 : 1;
			const offset = rule.repeat === 'monthly' ? Number(rule.start) - day
				: rule.repeat === 'weekly' ? (Number(rule.start) - cursor.dayOfWeek + 7) % 7 : 0;
			const remaining = cursor.until(end).days - offset;
			if (offset >= 0 && remaining >= 0) {
				const count = rule.repeat === 'monthly' ? 1 : Math.floor(remaining / step) + 1;
				if (visit(cursor.add({ days: offset }), step, count)) return true;
			}
		}
		cursor = end.add({ days: 1 });
	}
	return false;
}

// Count Gregorian monthly starts through a date without walking every month since the lower bound.
function monthlyOrdinal(rule: CalendarInterval, through: TemporalTypes.PlainDate): number {
	const day = Number(rule.start);
	const year = through.year - 1;
	const leapYears = Math.floor(year / 4) - Math.floor(year / 100) + Math.floor(year / 400);
	const monthLengths = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
	let result = 0;
	for (let month = rule.month ?? 1; month <= (rule.month ?? 12); month++) {
		const limit = monthLengths[month - 1];
		result += day <= limit ? year : month === 2 && day === 29 ? leapYears : 0;
		if ((month < through.month || month === through.month && day <= through.day) &&
				day <= limit + Number(month === 2 && through.inLeapYear)) result++;
	}
	return result;
}

/** Match local wall time. An interval starting in a selected month can continue into the next month. */
export function matchesCalendarInterval(input: CalendarInterval, now = Temporal.Now.plainDateTimeISO()): boolean {
	const rule = input.repeat !== 'once' && input.start && fullDate.test(input.start) ? normalizeCalendarInterval(input) : input;
	if (!rule) return false;
	const since = rule.since ? Temporal.PlainDate.from(rule.since) : undefined;
	const today = now.toPlainDate();
	if (since && compare(today, since) < 0) return false;
	if (rule.repeat === 'once') {
		const first = calendarStartDate(rule.calendar, rule.start);
		return !!first && includesTime(rule, first, now);
	}
	if (rule.repeat === 'yearly') return yearlyMatches(rule, now, since);
	let earliest = today.subtract({ days: rule.days - 1 });
	if (since && compare(earliest, since) < 0) earliest = since;
	let occurrence: TemporalTypes.PlainDate | undefined;
	visitStarts(rule, earliest, today, (first, step, count) => {
		if (includesTime(rule, first, now)) occurrence = first;
		else if (count > 1) {
			// Only the start on the earliest date can have ended already on the last day.
			const next = first.add({ days: step });
			if (includesTime(rule, next, now)) occurrence = next;
		}
		return !!occurrence;
	});
	if (!occurrence) return false;
	if (!rule.count || !since) return true;
	if (rule.repeat === 'monthly' && rule.calendar === 'gregorian') {
		return monthlyOrdinal(rule, occurrence) - monthlyOrdinal(rule, since.subtract({ days: 1 })) <= rule.count;
	}
	const upperBound = rule.repeat === 'monthly' ? (occurrence.year - since.year + 2) * 13
		: Math.floor(since.until(occurrence).days / (rule.repeat === 'weekly' ? 7 : 1)) + 1;
	if (upperBound <= rule.count) return true;
	let count = 0;
	const limit = rule.count;
	return !visitStarts(rule, since, occurrence, (_first, _step, n) => (count += n) > limit);
}
