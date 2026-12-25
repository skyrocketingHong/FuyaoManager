// Recurrence fields follow robot-platform/libraries/ui/CalendarIntervalEditor.tsx.
import { Input, Select } from 'antd';
import { LunarDay, LunarMonth, LunarYear } from 'tyme4ts';
import { resolveCalendarI18n, useCalendarI18n, type CalendarI18n } from "./calendarI18n";
import { calendarFrequencies, calendarStartDate, calendarYearLimits, toLunarDateText, type CalendarInterval } from 'fuyao-decorations/calendar';
import { Temporal } from '../core/time/temporal';
import "../styles/calendar-interval.css";

const anchors = ['gregorian', 'lunar', 'qingming', 'eve'] as const;
type Anchor = (typeof anchors)[number];
type Frequency = CalendarInterval['repeat'] | 'whole-month';
type FieldError = { input: string; description: string };
const pad = (n: number) => String(n).padStart(2, '0');

function inputProps(id: string, error?: FieldError) {
	const invalid = error?.input === id;
	return { id, status: invalid ? 'error' as const : undefined,
		'aria-invalid': invalid || undefined, 'aria-describedby': invalid ? error.description : undefined };
}

function Choice<T extends string | number>({ id, label, value, options, onChange }: {
	id: string; label: string; value: T; options: { value: T; label: string }[]; onChange: (value: T) => void;
}) {
	return <div className="calendar-select-field">
		<label htmlFor={id}>{label}</label>
		<Select<T> id={id} value={value} options={options} virtual={false} onChange={onChange} />
	</div>;
}

function monthName(i18n: CalendarI18n, calendar: CalendarInterval['calendar'], month: number) {
	const t = i18n.t.bind(i18n);
	const n = Math.abs(month);
	const locale = i18n.locale;
	if (calendar === 'gregorian') return new Intl.DateTimeFormat(locale, { month: 'long', timeZone: 'UTC' }).format(Date.UTC(2000, n - 1, 1));
	const name = locale === 'zh-CN' ? LunarMonth.NAMES[n - 1] : t('calendar.monthNumber', { month: n });
	return month < 0 ? t('calendar.leapMonth', { month: name }) : name;
}

function dayName(i18n: CalendarI18n, calendar: CalendarInterval['calendar'], day: number) {
	const t = i18n.t.bind(i18n);
	if (calendar === 'lunar' && i18n.locale === 'zh-CN') return LunarDay.NAMES[day - 1];
	return t(calendar === 'lunar' ? 'calendar.dayNumber' : 'calendar.monthDayNumber', { day });
}

function weekdayName(i18n: CalendarI18n, day: number) {
	const t = i18n.t.bind(i18n);
	return new Intl.DateTimeFormat(i18n.locale, { weekday: 'long', timeZone: 'UTC' }).format(Date.UTC(2000, 0, 2 + day));
}

const monthNumbers = Array.from({ length: 12 }, (_, i) => i + 1);

function validYear(year: string) {
	return /^\d{4}$/.test(year) && +year >= calendarYearLimits.min && +year <= calendarYearLimits.max;
}

function DateParts({ id, value, error, onChange }: {
	id: string; value: CalendarInterval; error?: FieldError; onChange: (start: string) => void;
}) {
	const i18n = useCalendarI18n();
	const t = i18n.t.bind(i18n);
	const { calendar, repeat, start = '' } = value;
	const fixed = repeat === 'once';
	const lunar = calendar === 'lunar';
	const parts = start.split('-');
	const year = fixed ? parts.shift() ?? '' : '';
	const [m = '01', d = '01'] = parts;
	const month = parseInt(m, 10) * (m.endsWith('L') ? -1 : 1);
	const day = Number(d);
	const leap = validYear(year) ? LunarYear.fromYear(year).getLeapMonth() : 0;
	const months = monthNumbers.flatMap(n => lunar && (!fixed || leap === n) ? [n, -n] : [n]);
	const limit = (y: string, m: number) => lunar
		? fixed && validYear(y) ? LunarMonth.fromYm(y, m).getDayCount() : 30
		: Temporal.PlainDate.from({ year: 2000, month: m, day: 1 }).daysInMonth;
	function change(y: string, m: number, d: number) {
		if (lunar && fixed && validYear(y) && m < 0 && LunarYear.fromYear(y).getLeapMonth() !== -m) m = -m;
		onChange(`${fixed ? y + '-' : ''}${pad(Math.abs(m))}${m < 0 ? 'L' : ''}-${pad(Math.min(d, limit(y, m)))}`);
	}
	return <>
		{fixed && <label htmlFor={`${id}-year`}>{t('calendar.lunarYear')}
			<Input {...inputProps(`${id}-year`, error)} type="number" min={calendarYearLimits.min} max={calendarYearLimits.max}
				required value={year} onChange={event => change(event.target.value, month, day)} />
		</label>}
		<Choice id={`${id}-month`} label={t(lunar ? 'calendar.lunarMonth' : 'calendar.month')} value={month}
			options={months.map(value => ({ value, label: monthName(i18n, calendar, value) }))} onChange={next => change(year, next, day)} />
		<Choice id={`${id}-day`} label={t(lunar ? 'calendar.lunarDay' : 'calendar.dayOfMonth')} value={day}
			options={Array.from({ length: limit(year, month) }, (_, i) => ({ value: i + 1, label: dayName(i18n, calendar, i + 1) }))}
			onChange={next => change(year, month, next)} />
	</>;
}

export function calendarIntervalLabel(rule: CalendarInterval, i18n?: CalendarI18n): string {
	const resolved = resolveCalendarI18n(i18n);
	const t = resolved.t.bind(resolved);
	i18n = resolved;
	const { calendar, repeat, start = '' } = rule;
	const parts = start.split('-');
	const year = repeat === 'once' ? parts.shift() : undefined;
	const [m, d] = parts;
	let pattern: string | undefined;
	if (repeat === 'weekly') pattern = weekdayName(i18n, Number(start));
	else if (repeat === 'monthly') pattern = calendar === 'lunar' && !rule.month ? t('calendar.lunarDayOnly', { day: dayName(i18n, calendar, Number(start)) }) : dayName(i18n, calendar, Number(start));
	else if (repeat !== 'daily') {
		if (m === 'qingming' || m === 'eve') {
			const event = t(`calendar.anchor.${m}`);
			pattern = year ? t('calendar.yearEvent', { year, event }) : event;
		} else if (calendar === 'lunar') {
			const values = { month: monthName(i18n, calendar, parseInt(m, 10) * (m.endsWith('L') ? -1 : 1)), day: dayName(i18n, calendar, Number(d)) };
			pattern = year ? t('calendar.lunarDate', { ...values, year }) : t('calendar.lunarAnniversary', values);
		} else {
			pattern = year ? start : new Intl.DateTimeFormat(i18n.locale, { month: 'long', day: 'numeric', timeZone: 'UTC' })
				.format(Date.UTC(2000, Number(m) - 1, Number(d)));
		}
	}
	const month = rule.month && monthName(i18n, calendar, rule.month);
	const hours = rule.startTime || rule.endTime ? t(rule.days > 1 ? 'calendar.timesAcrossDays' : 'calendar.times', {
		start: rule.startTime ?? '00:00', end: rule.endTime ?? '24:00'
	}) : t('calendar.allDay');
	return [repeat !== 'once' && t(`calendar.repeat.${repeat}`), month && (calendar === 'lunar' ? t('calendar.lunarMonthOnly', { month }) : month),
		pattern, rule.days > 1 && t('calendar.daySpan', { days: rule.days }), hours, rule.count && t('calendar.totalCount', { count: rule.count })]
		.filter(Boolean).join(i18n.locale === 'zh-CN' ? '，' : ', ');
}

export function CalendarIntervalEditor({ id, value, error, onChange }: {
	id: string; value: CalendarInterval; error?: FieldError; onChange: (value: CalendarInterval) => void;
}) {
	const i18n = useCalendarI18n();
	const t = i18n.t.bind(i18n);
	const { repeat, calendar, start = '' } = value;
	const anniversary = repeat === 'once' || repeat === 'yearly';
	const anchor: Anchor = /(^|-)qingming$/.test(start) ? 'qingming' : /(^|-)eve$/.test(start) ? 'eve' : calendar;
	const special = anchor === 'qingming' || anchor === 'eve';
	const wholeMonth = repeat === 'daily' && !!value.month && value.days === 1 && !value.startTime && !value.endTime;
	const set = (fields: Partial<CalendarInterval>) => onChange({ ...value, ...fields });
	const today = Temporal.Now.plainDateISO();
	function sampleDate() {
		if (repeat === 'once') return calendarStartDate(calendar, start) ?? today;
		if (repeat === 'yearly') {
			for (let y = today.year; y <= Math.min(today.year + 200, 9999); y++) {
				const date = calendarStartDate(calendar, start, y);
				if (date) return date;
			}
		}
		return today;
	}
	function changePattern(next: Frequency, kind: Anchor = anchor) {
		const date = sampleDate();
		const nextRepeat = next === 'whole-month' ? 'daily' : next;
		const nextCalendar = kind === 'lunar' || kind === 'eve' ? 'lunar' : 'gregorian';
		const first = calendarStartDate('lunar', '01-01', calendarYearLimits.min)!;
		const last = calendarStartDate('lunar', 'eve', calendarYearLimits.max)!;
		const supported = Temporal.PlainDate.compare(date, first) < 0 ? first : Temporal.PlainDate.compare(date, last) > 0 ? last : date;
		const text = nextCalendar === 'lunar' ? toLunarDateText(supported) : date.toString();
		const [y, m, d] = text.split('-');
		const year = kind === 'qingming' ? String(Math.min(calendarYearLimits.max, Math.max(calendarYearLimits.min, Number(y)))) : y;
		const pattern = kind === 'qingming' || kind === 'eve' ? kind : `${m}-${d}`;
		const nextStart = nextRepeat === 'once' ? `${year}-${pattern}` : nextRepeat === 'yearly' ? pattern
			: nextRepeat === 'monthly' ? repeat === 'monthly' ? pad(Math.min(Number(start), nextCalendar === 'lunar' ? 30 : 31)) : d
			: nextRepeat === 'weekly' ? repeat === 'weekly' ? start : String(date.dayOfWeek) : undefined;
		const nextMonth = next === 'whole-month' ? value.month ?? parseInt(m, 10)
			: nextRepeat === 'once' || nextRepeat === 'yearly' || wholeMonth && next === 'daily' ? undefined : value.month;
		set({ repeat: nextRepeat, calendar: nextCalendar, start: nextStart, month: nextMonth,
			...(next === 'whole-month' && { days: 1, startTime: undefined, endTime: undefined }),
			...(nextRepeat === 'once' && { count: undefined, since: undefined }) });
	}

	return <fieldset className="calendar-interval-fields" id={id}>
		<legend>{t('calendar.interval')}</legend>
		<Choice<Frequency> id={`${id}-repeat`} label={t('calendar.frequency')} value={wholeMonth ? 'whole-month' : repeat}
			options={[...calendarFrequencies.map(value => ({ value, label: t(`calendar.repeat.${value}`) })), { value: 'whole-month', label: t('calendar.wholeMonth') }]}
			onChange={next => changePattern(next)} />
		<Choice<Anchor> id={`${id}-anchor`} label={t('calendar.dateType')} value={anchor}
			options={anchors.filter(v => anniversary || v === 'gregorian' || v === 'lunar').map(value => ({ value, label: t(`calendar.anchor.${value}`) }))}
			onChange={next => changePattern(wholeMonth ? 'whole-month' : repeat, next)} />
		{repeat === 'once' && anchor === 'gregorian' && <label htmlFor={`${id}-date`}>{t('calendar.startDate')}
			<Input {...inputProps(`${id}-date`, error)} type="date" min="0001-01-01" max="9999-12-31" required
				value={start} onChange={event => set({ start: event.target.value })} />
		</label>}
		{!special && (repeat === 'yearly' || repeat === 'once' && calendar === 'lunar') &&
			<DateParts id={id} value={value} error={error} onChange={start => set({ start })} />}
		{special && repeat === 'once' && <label htmlFor={`${id}-year`}>{t(anchor === 'eve' ? 'calendar.lunarYear' : 'calendar.startYear')}
			<Input {...inputProps(`${id}-year`, error)} type="number" min={calendarYearLimits.min} max={calendarYearLimits.max} required
				value={start.split('-')[0]} onChange={event => set({ start: `${event.target.value}-${anchor}` })} />
		</label>}
		{!anniversary && <Choice id={`${id}-filter-month`} value={value.month ?? 0} label={t('calendar.monthFilter')}
			options={[{ value: 0, label: t('calendar.allMonths') }, ...monthNumbers.map(value => ({ value, label: monthName(i18n, calendar, value) }))]}
			onChange={month => set({ month: month || undefined })} />}
		{repeat === 'monthly' && <Choice id={`${id}-day`} value={start} label={t('calendar.dayOfMonth')}
			options={Array.from({ length: calendar === 'lunar' ? 30 : 31 }, (_, i) => ({ value: pad(i + 1), label: dayName(i18n, calendar, i + 1) }))}
			onChange={start => set({ start })} />}
		{repeat === 'weekly' && <Choice id={`${id}-weekday`} value={start} label={t('calendar.weekday')}
			options={Array.from({ length: 7 }, (_, i) => ({ value: String(i + 1), label: weekdayName(i18n, i + 1) }))} onChange={start => set({ start })} />}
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
		{repeat !== 'once' && <label htmlFor={`${id}-count`}>{t('calendar.count')}
			<Input {...inputProps(`${id}-count`, error)} type="number" min={1} max={9999} placeholder={t('calendar.unlimited')}
				value={value.count ?? ''} onChange={event => {
					const count = event.target.value ? Number(event.target.value) : undefined;
					set({ count, since: value.since ?? (count ? today.toString() : undefined) });
				}} />
		</label>}
		{repeat !== 'once' && (value.count !== undefined || value.since) && <label htmlFor={`${id}-since`}>{t('calendar.since')}
			<Input {...inputProps(`${id}-since`, error)} type="date" min="0001-01-01" max="9999-12-31" required={value.count !== undefined}
				value={value.since ?? ''} onChange={event => set({ since: event.target.value || undefined })} />
		</label>}
	</fieldset>;
}
