// Scheduling from robot-platform/libraries/platform-ui/lib/presentation/decorationSchedule.ts (2206b14a).
import { calendarSolarTermName, matchesCalendarInterval, normalizeCalendarInterval, type CalendarInterval } from '../time/calendarInterval';
import { Temporal, type TemporalTypes } from '../time/temporal';

export const decorationSolarTerms = [
	{ id: 'lichun', label: '立春' }, { id: 'yushui', label: '雨水' }, { id: 'jingzhe', label: '惊蛰' },
	{ id: 'chunfen', label: '春分' }, { id: 'qingming', label: '清明' }, { id: 'guyu', label: '谷雨' },
	{ id: 'lixia', label: '立夏' }, { id: 'xiaoman', label: '小满' }, { id: 'mangzhong', label: '芒种' },
	{ id: 'xiazhi', label: '夏至' }, { id: 'xiaoshu', label: '小暑' }, { id: 'dashu', label: '大暑' },
	{ id: 'liqiu', label: '立秋' }, { id: 'chushu', label: '处暑' }, { id: 'bailu', label: '白露' },
	{ id: 'qiufen', label: '秋分' }, { id: 'hanlu', label: '寒露' }, { id: 'shuangjiang', label: '霜降' },
	{ id: 'lidong', label: '立冬' }, { id: 'xiaoxue', label: '小雪' }, { id: 'daxue', label: '大雪' },
	{ id: 'dongzhi', label: '冬至' }, { id: 'xiaohan', label: '小寒' }, { id: 'dahan', label: '大寒' },
] as const;
export type SolarTermId = (typeof decorationSolarTerms)[number]['id'];

export const decorationHolidays = [
	{ id: 'new-year', calendar: 'gregorian', start: '01-01' },
	{ id: 'new-years-eve', calendar: 'lunar', start: 'eve' },
	{ id: 'spring-festival', calendar: 'lunar', start: '01-01' },
	{ id: 'lantern-festival', calendar: 'lunar', start: '01-15' },
	{ id: 'qingming', calendar: 'gregorian', start: 'qingming' },
	{ id: 'labour-day', calendar: 'gregorian', start: '05-01' },
	{ id: 'dragon-boat', calendar: 'lunar', start: '05-05' },
	{ id: 'qixi', calendar: 'lunar', start: '07-07' },
	{ id: 'mid-autumn', calendar: 'lunar', start: '08-15' },
	{ id: 'double-ninth', calendar: 'lunar', start: '09-09' },
	{ id: 'national-day', calendar: 'gregorian', start: '10-01' },
	{ id: 'memorial-day', calendar: 'gregorian', start: '12-13' },
	{ id: 'christmas', calendar: 'gregorian', start: '12-25' }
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
	| { mode: 'solar-term'; term: SolarTermId }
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
	const { mode, term, holiday, period, start, end } = value as Record<string, unknown>;
	switch (mode) {
		case 'calendar': return normalizeCalendarInterval(value);
		case 'always':
			return { mode };
		case 'solar-term': {
			const entry = decorationSolarTerms.find(item => item.id === term);
			if (entry && Object.keys(value).length === 2) return { mode, term: entry.id };
			break;
		}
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
		case 'solar-term': {
			const name = decorationSolarTerms.find(item => item.id === schedule.term)?.label;
			return !!name && calendarSolarTermName(now) === name;
		}
		case 'holiday': {
			const holiday = decorationHolidays.find(({ id }) => id === schedule.holiday);
			return !!holiday && matchesCalendarInterval({ mode: 'calendar', calendar: holiday.calendar,
				start: holiday.start, repeat: 'yearly', days: 1 }, now);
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
