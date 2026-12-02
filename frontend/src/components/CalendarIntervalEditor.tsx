// Adapted from robot-platform/libraries/ui/CalendarIntervalEditor.tsx (accea6b0).
import { Input, Select } from 'antd';
import { LunarDay, LunarMonth, LunarYear } from 'tyme4ts';
import { i18nSnapshot, t } from '../lib/i18n/index';
import { calendarStartDate, calendarYearLimits, toLunarDateText, type CalendarInterval } from '../lib/time/calendarInterval';
import { Temporal } from '../lib/time/temporal';
import './calendar-interval.css';

const anchors = ['gregorian', 'lunar', 'qingming', 'eve'] as const;
const frequencies = ['once', 'daily', 'weekly', 'yearly'] as const;
type Anchor = (typeof anchors)[number];
type FieldError = { input: string; description: string };

function inputProps(id: string, error?: FieldError) {
	const invalid = error?.input === id;
	return { id, status: invalid ? 'error' as const : undefined,
		'aria-invalid': invalid || undefined, 'aria-describedby': invalid ? error.description : undefined };
}

function lunarMonthName(month: number) {
	const n = Math.abs(month);
	const name = i18nSnapshot().locale === 'zh-CN' ? LunarMonth.NAMES[n - 1] : t('calendar.monthNumber', { month: n });
	return month < 0 ? t('calendar.leapMonth', { month: name }) : name;
}

function lunarDayName(day: number) {
	return i18nSnapshot().locale === 'zh-CN' ? LunarDay.NAMES[day - 1] : t('calendar.dayNumber', { day });
}

function splitLunarDate(start: string) {
	const [, year, m, leap, day] = /^(.*)-(\d{2})(L?)-(\d{2})$/.exec(start) ?? [];
	return { year: year ?? '', month: Number(m) * (leap ? -1 : 1), day: Number(day) };
}

function validYear(year: string) {
	return /^\d{4}$/.test(year) && +year >= calendarYearLimits.min && +year <= calendarYearLimits.max;
}

function LunarDateFields({ id, start, error, onChange }: {
	id: string; start: string; error?: FieldError; onChange: (start: string) => void;
}) {
	const { year, month, day } = splitLunarDate(start);
	const valid = validYear(year);
	const leap = valid ? LunarYear.fromYear(year).getLeapMonth() : Math.max(0, -month);
	const months = Array.from({ length: 12 }, (_, i) => i + 1).flatMap(n => n === leap ? [n, -n] : [n]);
	const limit = valid ? LunarMonth.fromYm(year, month).getDayCount() : 30;
	function change(nextYear: string, nextMonth: number, nextDay: number) {
		if (validYear(nextYear)) {
			if (nextMonth < 0 && LunarYear.fromYear(nextYear).getLeapMonth() !== -nextMonth) nextMonth = -nextMonth;
			nextDay = Math.min(nextDay, LunarMonth.fromYm(nextYear, nextMonth).getDayCount());
		}
		onChange(`${nextYear}-${String(Math.abs(nextMonth)).padStart(2, '0')}${nextMonth < 0 ? 'L' : ''}-${String(nextDay).padStart(2, '0')}`);
	}
	return <>
		<label htmlFor={`${id}-year`}>{t('calendar.lunarYear')}
			<Input {...inputProps(`${id}-year`, error)} type="number" min={calendarYearLimits.min}
				max={calendarYearLimits.max} required value={year} onChange={event => change(event.target.value, month, day)} />
		</label>
		<div className="calendar-select-field">
			<label htmlFor={`${id}-month`}>{t('calendar.lunarMonth')}</label>
			<Select id={`${id}-month`} value={month} virtual={false} options={months.map(value => ({ value, label: lunarMonthName(value) }))}
				onChange={value => change(year, value, day)} />
		</div>
		<div className="calendar-select-field">
			<label htmlFor={`${id}-day`}>{t('calendar.lunarDay')}</label>
			<Select id={`${id}-day`} value={day} virtual={false}
				options={Array.from({ length: limit }, (_, i) => ({ value: i + 1, label: lunarDayName(i + 1) }))}
				onChange={value => change(year, month, value)} />
		</div>
	</>;
}

export function calendarIntervalLabel(rule: CalendarInterval): string {
	let date = rule.start;
	if (date.endsWith('-eve') || date.endsWith('-qingming')) {
		date = t('calendar.yearEvent', { year: date.slice(0, 4), event: t(date.endsWith('-eve') ? 'calendar.anchor.eve' : 'calendar.anchor.qingming') });
	} else if (rule.calendar === 'lunar') {
		const { year, month, day } = splitLunarDate(date);
		date = t('calendar.lunarDate', { year, month: lunarMonthName(month), day: lunarDayName(day) });
	}
	const time = rule.startTime || rule.endTime ? t(rule.days > 1 ? 'calendar.timesAcrossDays' : 'calendar.times', {
		start: rule.startTime ?? '00:00', end: rule.endTime ?? '24:00'
	}) : t('calendar.allDay');
	return [date, rule.days > 1 && t('calendar.daySpan', { days: rule.days }), time,
		rule.repeat !== 'once' && t(`calendar.repeat.${rule.repeat}`),
		rule.count && t('calendar.totalCount', { count: rule.count })].filter(Boolean).join(' · ');
}

export function CalendarIntervalEditor({ id, value, error, onChange }: {
	id: string; value: CalendarInterval; error?: FieldError; onChange: (value: CalendarInterval) => void;
}) {
	const anchor: Anchor = value.start.endsWith('-qingming') ? 'qingming' : value.start.endsWith('-eve') ? 'eve' : value.calendar;
	const set = (fields: Partial<CalendarInterval>) => onChange({ ...value, ...fields });
	function changeAnchor(next: Anchor) {
		const date = calendarStartDate(value.calendar, value.start) ?? Temporal.Now.plainDateISO();
		if (next === 'gregorian') return set({ calendar: next, start: date.toString() });
		if (next === 'qingming') {
			const year = Math.min(calendarYearLimits.max, Math.max(calendarYearLimits.min, date.year));
			return set({ calendar: 'gregorian', start: `${year}-qingming` });
		}
		const first = calendarStartDate('lunar', `${calendarYearLimits.min}-01-01`)!;
		const last = calendarStartDate('lunar', `${calendarYearLimits.max}-eve`)!;
		const supportedDate = Temporal.PlainDate.compare(date, first) < 0 ? first :
			Temporal.PlainDate.compare(date, last) > 0 ? last : date;
		const lunar = toLunarDateText(supportedDate);
		set({ calendar: 'lunar', start: next === 'eve' ? `${lunar.slice(0, 4)}-eve` : lunar });
	}

	return <fieldset className="calendar-interval-fields" id={id}>
		<legend>{t('calendar.interval')}</legend>
		<div className="calendar-select-field">
			<label htmlFor={`${id}-anchor`}>{t('calendar.dateType')}</label>
			<Select<Anchor> id={`${id}-anchor`} value={anchor} virtual={false}
				options={anchors.map(value => ({ value, label: t(`calendar.anchor.${value}`) }))} onChange={changeAnchor} />
		</div>
		{anchor === 'gregorian' && <label htmlFor={`${id}-date`}>{t('calendar.startDate')}
			<Input {...inputProps(`${id}-date`, error)} type="date" min="0001-01-01" max="9999-12-31" required
				value={value.start} onChange={event => set({ start: event.target.value })} />
		</label>}
		{anchor === 'lunar' && <LunarDateFields id={id} start={value.start} error={error} onChange={start => set({ start })} />}
		{(anchor === 'qingming' || anchor === 'eve') && <label htmlFor={`${id}-year`}>{t(anchor === 'eve' ? 'calendar.lunarYear' : 'calendar.startYear')}
			<Input {...inputProps(`${id}-year`, error)} type="number" min={calendarYearLimits.min} max={calendarYearLimits.max} required
				value={value.start.slice(0, -anchor.length - 1)} onChange={event => set({ start: `${event.target.value}-${anchor}` })} />
		</label>}
		<label htmlFor={`${id}-days`}>{t('calendar.days')}
			<Input {...inputProps(`${id}-days`, error)} type="number" min={1} max={366} required value={value.days || ''}
				onChange={event => set({ days: Number(event.target.value) })} />
		</label>
		<label htmlFor={`${id}-start-time`}>{t('calendar.startTime')}
			<Input {...inputProps(`${id}-start-time`, error)} type="time" value={value.startTime ?? ''}
				onChange={event => set({ startTime: event.target.value || undefined })} />
		</label>
		<label htmlFor={`${id}-end-time`}>{t('calendar.endTime')}
			<Input {...inputProps(`${id}-end-time`, error)} type="time" value={value.endTime ?? ''}
				onChange={event => set({ endTime: event.target.value || undefined })} />
		</label>
		<div className="calendar-select-field">
			<label htmlFor={`${id}-repeat`}>{t('calendar.frequency')}</label>
			<Select<CalendarInterval['repeat']> id={`${id}-repeat`} value={value.repeat} virtual={false}
				options={frequencies.map(value => ({ value, label: t(`calendar.repeat.${value}`) }))}
				onChange={repeat => set({ repeat, count: repeat === 'once' ? undefined : value.count })} />
		</div>
		{value.repeat !== 'once' && <label htmlFor={`${id}-count`}>{t('calendar.count')}
			<Input {...inputProps(`${id}-count`, error)} type="number" min={1} max={9999} placeholder={t('calendar.unlimited')}
				value={value.count ?? ''} onChange={event => set({ count: event.target.value ? Number(event.target.value) : undefined })} />
		</label>}
	</fieldset>;
}
