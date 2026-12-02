// Scheduling from robot-platform/libraries/platform-ui/lib/presentation/decorationSchedule.ts (2206b14a).
import { matchesCalendarInterval, normalizeCalendarInterval, toLunarDateText, type CalendarInterval } from '../time/calendarInterval';
import { Temporal, type TemporalTypes } from '../time/temporal';

export const decorationHolidays = [
	{ id: 'new-year', month: 1, day: 1 },
	{ id: 'labour-day', month: 5, day: 1 },
	{ id: 'mid-autumn', month: 8, day: 15 },
	{ id: 'memorial-day', month: 12, day: 13 },
	{ id: 'national-day', month: 10, day: 1 },
	{ id: 'christmas', month: 12, day: 25 }
] as const;

export const decorationSeasons = [
	{ id: 'spring', months: [3, 4, 5] },
	{ id: 'summer', months: [6, 7, 8] },
	{ id: 'autumn', months: [9, 10, 11] },
	{ id: 'winter', months: [12, 1, 2] }
] as const;

type Holiday = (typeof decorationHolidays)[number]['id'];
type Season = (typeof decorationSeasons)[number]['id'];
export type DateRange = { start: string; end: string };
export type DecorationSchedule =
	| CalendarInterval
	| { mode: 'always' }
	| { mode: 'holiday'; holiday: Holiday }
	| { mode: 'period'; period: Season }
	| ({ mode: 'daily' } & DateRange)
	| ({ mode: 'custom' } & DateRange);

export type DecorationRule = {
	id: string;
	effect: string;
	enabled: boolean;
	schedule: DecorationSchedule;
	dateRange?: DateRange;
};

const clockTime = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const calendarTime = /^(?!0000)\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const calendarDate = /^(?!0000)\d{4}-\d{2}-\d{2}$/;

export function normalizeDecorationDateRange(value: unknown): DateRange | undefined {
	if (!value || typeof value !== 'object') return;
	const { start, end } = value as Record<string, unknown>;
	if (typeof start !== 'string' || typeof end !== 'string' || start.length !== 10 || end.length !== 10 ||
		!calendarDate.test(start) || !calendarDate.test(end)) return;
	try {
		if (Temporal.PlainDate.compare(start, end) <= 0) return { start, end };
	} catch (error) {
		if (!(error instanceof RangeError)) throw error;
	}
}

export function normalizeDecorationSchedule(value: unknown): DecorationSchedule | undefined {
	if (!value || typeof value !== 'object') return;
	const { mode, holiday, period, start, end } = value as Record<string, unknown>;
	switch (mode) {
		case 'calendar': return normalizeCalendarInterval(value);
		case 'always':
			return { mode };
		case 'holiday': {
			const match = decorationHolidays.find(({ id }) => id === holiday);
			if (match) return { mode, holiday: match.id };
			break;
		}
		case 'period': {
			const match = decorationSeasons.find(({ id }) => id === period);
			if (match) return { mode, period: match.id };
			break;
		}
		case 'daily':
			if (typeof start === 'string' && typeof end === 'string' && start.length === 5 && end.length === 5 &&
				clockTime.test(start) && clockTime.test(end) && Temporal.PlainTime.compare(start, end) !== 0) {
				return { mode, start, end };
			}
			break;
		case 'custom':
			if (typeof start !== 'string' || typeof end !== 'string' || start.length !== 16 || end.length !== 16 ||
				!calendarTime.test(start) || !calendarTime.test(end)) break;
			try {
				if (Temporal.PlainDateTime.compare(start, end) < 0) return { mode, start, end };
			} catch (error) {
				if (!(error instanceof RangeError)) throw error;
			}
			break;
	}
}

function matchesSchedule(schedule: DecorationSchedule, now: TemporalTypes.PlainDateTime): boolean {
	switch (schedule.mode) {
		case 'calendar': return matchesCalendarInterval(schedule, now);
		case 'always':
			return true;
		case 'holiday': {
			const holiday = decorationHolidays.find(({ id }) => id === schedule.holiday);
			if (holiday?.id === 'mid-autumn') return toLunarDateText(now.toPlainDate()).endsWith('-08-15');
			return holiday?.month === now.month && holiday.day === now.day;
		}
		case 'period': {
			const season = decorationSeasons.find(({ id }) => id === schedule.period);
			return season?.months.some((month) => month === now.month) ?? false;
		}
		case 'daily': {
			const time = now.toPlainTime();
			const afterStart = Temporal.PlainTime.compare(time, schedule.start) >= 0;
			const beforeEnd = Temporal.PlainTime.compare(time, schedule.end) < 0;
			return Temporal.PlainTime.compare(schedule.start, schedule.end) < 0
				? afterStart && beforeEnd
				: afterStart || beforeEnd;
		}
		case 'custom':
			return Temporal.PlainDateTime.compare(now, schedule.start) >= 0 &&
				Temporal.PlainDateTime.compare(now, schedule.end) < 0;
	}
}

// All schedule fields are scalar. Optional inputs omitted from storage may be undefined in an editor draft.
export function sameDecorationSchedule(a: DecorationSchedule, b: DecorationSchedule): boolean {
	const left: Record<string, unknown> = a;
	const right: Record<string, unknown> = b;
	return Object.keys(left).every(key => left[key] === right[key]) &&
		Object.keys(right).every(key => right[key] === left[key]);
}

export function selectDecorationRules(
	rules: readonly DecorationRule[],
	available: ReadonlySet<string>,
	now = Temporal.Now.plainDateTimeISO()
): DecorationRule[] {
	const today = now.toPlainDate();
	const selected = new Set<string>();
	return rules.filter(({ enabled, effect, dateRange, schedule }) => {
		if (!enabled || !available.has(effect) || selected.has(effect)) return false;
		if (dateRange && (Temporal.PlainDate.compare(today, dateRange.start) < 0 ||
			Temporal.PlainDate.compare(today, dateRange.end) > 0)) return false;
		if (!matchesSchedule(schedule, now)) return false;
		selected.add(effect);
		return true;
	});
}
