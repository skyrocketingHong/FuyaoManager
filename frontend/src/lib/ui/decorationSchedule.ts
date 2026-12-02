// Scheduling from robot-platform/libraries/platform-ui/lib/presentation/decorationSchedule.ts (2206b14a).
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

export const holidayRules: readonly DecorationRule[] = decorationHolidays.map(({ id }) => ({
	id: `holiday-${id}`, enabled: true, effect: id,
	schedule: { mode: 'holiday', holiday: id }
}));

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

// Read the lunar month directly from ICU. Some ICU versions return "Mo8"
// to the Temporal polyfill's month parser for an ordinary (non-leap) month.
const lunarDate = new Intl.DateTimeFormat('zh-CN', {
	calendar: 'chinese', numberingSystem: 'latn', timeZone: 'UTC', month: 'long', day: 'numeric'
});

function isMidAutumn(date: TemporalTypes.PlainDate): boolean {
	if (lunarDate.resolvedOptions().calendar !== 'chinese') return false;
	const parts = lunarDate.formatToParts(date.toZonedDateTime('UTC').epochMilliseconds);
	return parts.some(part => part.type === 'month' && part.value === '八月') &&
		parts.some(part => part.type === 'day' && part.value === '15');
}

function matchesSchedule(schedule: DecorationSchedule, now: TemporalTypes.PlainDateTime): boolean {
	switch (schedule.mode) {
		case 'always':
			return true;
		case 'holiday': {
			const holiday = decorationHolidays.find(({ id }) => id === schedule.holiday);
			if (holiday?.id === 'mid-autumn') return isMidAutumn(now.toPlainDate());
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

export function selectDecorationRule(
	rules: readonly DecorationRule[],
	available: ReadonlySet<string>,
	now = Temporal.Now.plainDateTimeISO()
): DecorationRule | undefined {
	const today = now.toPlainDate();
	return rules.find(({ enabled, effect, dateRange, schedule }) => enabled && available.has(effect) &&
		(!dateRange || (Temporal.PlainDate.compare(today, dateRange.start) >= 0 &&
			Temporal.PlainDate.compare(today, dateRange.end) <= 0)) && matchesSchedule(schedule, now));
}
