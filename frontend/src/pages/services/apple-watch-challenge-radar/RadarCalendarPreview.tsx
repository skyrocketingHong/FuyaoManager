import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Alert, Button, Calendar, DatePicker, Empty, Input, Select } from 'antd';
import { PageTabs, useAnchoredPickerMotion } from 'manager-ui/forms';
import { DataTable } from 'manager-ui/tables';
import { t } from '../../../lib/i18n/index';
import { queryChoice, queryValue, usePageQuery } from '../../../lib/navigation/query';
import { formatTime, subscribeTime, timeSnapshot, validCalendarDate } from '../../../lib/time/index';
import { fromPickerDate, toPickerDate } from '../../../lib/time/picker';
import { Temporal } from '../../../lib/time/temporal';
import { eventPeriod, overlaps, parseRadarCalendar, type RadarCalendarEvent } from './radarCalendar';

const periods = ['ongoing', 'upcoming', 'ended'] as const;
const views = ['list', 'month'] as const;

// The service partitions history and upcoming at midnight UTC. Never shift
// all-day events into the preceding date in a negative browser offset.
function useRadarDay() {
	const [today, setToday] = useState(() => Temporal.Now.plainDateISO('UTC'));
	useEffect(() => {
		const refresh = () => setToday(Temporal.Now.plainDateISO('UTC'));
		const next = today.add({ days: 1 }).toZonedDateTime('UTC').epochMilliseconds;
		const timer = window.setTimeout(refresh, Math.max(1, next - Temporal.Now.instant().epochMilliseconds));
		document.addEventListener('visibilitychange', refresh);
		return () => {
			window.clearTimeout(timer);
			document.removeEventListener('visibilitychange', refresh);
		};
	}, [today]);
	return today;
}

function dayCount(date: string, count: number) {
	return t(count === 1 ? 'radar.daySingle' : 'radar.dayCount', { date, count });
}

function ChallengeView({ events }: { events: RadarCalendarEvent[] }) {
	const [query, setQuery] = usePageQuery();
	const view = queryChoice(query, 'view', views, 'list');
	const today = useRadarDay();
	const date = queryValue(query, 'date');
	const selected = date && validCalendarDate(date) ? Temporal.PlainDate.from(date) : today;
	const [search, setSearch] = useState('');
	const [period, setPeriod] = useState<typeof periods[number]>();
	const [region, setRegion] = useState<string>();
	const [workout, setWorkout] = useState<string>();
	const [year, setYear] = useState<string>();
	const [month, setMonth] = useState<string>();
	const pickerMotion = useAnchoredPickerMotion();
	const yearMotion = useAnchoredPickerMotion();
	const regions = [...new Set(events.flatMap((event) => event.region ? [event.region] : []))].sort();
	const workouts = [...new Set(events.flatMap((event) => event.workouts))].sort((a, b) => Number(a) - Number(b));
	const needle = search.trim().toLowerCase();
	const startOfMonth = month ? Temporal.PlainDate.from(month + '-01') : null;
	const endOfMonth = startOfMonth?.with({ day: startOfMonth.daysInMonth });
	const matches = events.filter((event) =>
		(!needle || event.summary.toLowerCase().includes(needle)) &&
		(!period || eventPeriod(event, today.toString()) === period) &&
		(!region || event.region === region) &&
		(!workout || event.workouts.includes(workout))
	);
	const visible = matches.filter((event) => {
		if (view === 'month') return overlaps(event, selected.toString());
		if (startOfMonth && endOfMonth) return overlaps(event, startOfMonth.toString(), endOfMonth.toString());
		return !year || overlaps(event, year + '-01-01', year + '-12-31');
	});
	if (period === 'upcoming') visible.sort((a, b) => a.startDate.localeCompare(b.startDate));
	if (period === 'ended') visible.sort((a, b) => b.endDate.localeCompare(a.endDate));
	const choose = (value: string) => setQuery({ date: value }, true);
	const yearLabel = t('radar.year');
	const monthLabel = t('calendar.month');
	return (
		<>
			<div className="radar-calendar-filters">
				<PageTabs value={view} ariaLabel={t('radar.view')}
					options={views.map((value) => ({ value, label: t(`radar.${value}`) }))}
					onChange={(value) => setQuery({ view: value === 'list' ? null : value })} />
				<Input allowClear aria-label={t('radar.search')} placeholder={t('radar.search')}
					value={search} onChange={(event) => setSearch(event.target.value)} />
				<Select allowClear aria-label={t('radar.period')} placeholder={t('radar.period')}
					value={period} onChange={setPeriod}
					options={periods.map((value) => ({ value, label: t(`radar.${value}`) }))} />
				{regions.length > 0 && <Select allowClear aria-label={t('radar.region')} placeholder={t('radar.region')}
					value={region} onChange={setRegion}
					options={regions.map((value) => ({ value, label: value }))} />}
				{workouts.length > 0 && <Select allowClear aria-label={t('radar.workout')} placeholder={t('radar.workout')}
					value={workout} onChange={setWorkout}
					options={workouts.map((value) => ({ value, label: t('radar.workoutID', { id: value }) }))} />}
				{view === 'list' && <>
					<DatePicker {...yearMotion} aria-label={yearLabel} placeholder={yearLabel} picker="year"
						value={year ? toPickerDate(Temporal.PlainDate.from(year + '-01-01')) : null}
						onChange={(next) => {
							setYear(next ? fromPickerDate(next).toString().slice(0, 4) : undefined);
							setMonth(undefined);
						}} />
					<DatePicker {...pickerMotion} aria-label={monthLabel} placeholder={monthLabel} picker="month"
						value={startOfMonth ? toPickerDate(startOfMonth) : null}
						onChange={(next) => {
							setMonth(next ? fromPickerDate(next).toString().slice(0, 7) : undefined);
							setYear(undefined);
						}} />
				</>}
			</div>
			{view === 'month' && <div className="radar-month">
				<Calendar fullscreen={false} mode="month" value={toPickerDate(selected)}
					headerRender={() => <div className="radar-month-nav">
						<Button disabled={selected.year === 1 && selected.month === 1} onClick={() => choose(selected.subtract({ months: 1 }).toString())}>{t('radar.previousMonth')}</Button>
						<DatePicker {...pickerMotion} allowClear={false} aria-label={t('radar.date')}
							value={toPickerDate(selected)} onChange={(next) => { if (next) choose(fromPickerDate(next).toString()); }} />
						<Button disabled={selected.year === 9999 && selected.month === 12} onClick={() => choose(selected.add({ months: 1 }).toString())}>{t('radar.nextMonth')}</Button>
						<Button onClick={() => choose(today.toString())}>{t('radar.today')}</Button>
					</div>}
					onSelect={(next) => choose(fromPickerDate(next).toString())}
					cellRender={(current, info) => {
						if (info.type !== 'date') return null;
						const day = fromPickerDate(current).toString();
						const onDay = matches.filter((event) => overlaps(event, day));
						return onDay.length ? <span className="radar-day-count"
							title={onDay.map((event) => event.summary).join('\n')}
							aria-label={dayCount(day, onDay.length)}>
							{onDay.length}
						</span> : null;
					}} />
				<strong aria-live="polite">{dayCount(formatTime(selected.toString()), visible.length)}</strong>
			</div>}
			{visible.length ? (
				<DataTable<RadarCalendarEvent>
					dataSource={visible} rowKey="uid"
					pagination={{ pageSize: 20, showSizeChanger: false, hideOnSinglePage: true }}
					expandable={{
						rowExpandable: (event) => !!event.description,
						expandedRowRender: (event) => <p className="radar-calendar-description">{event.description}</p>
					}}
					columns={[
						{ key: 'summary', dataIndex: 'summary', rowScope: 'row', title: t('radar.calendarChallenge') },
						{
							key: 'startDate', dataIndex: 'startDate', title: t('radar.calendarDate'),
							width: '35%', defaultSortOrder: 'descend',
							render: (_, { startDate, endDate }) => startDate === endDate
								? <time dateTime={startDate}>{formatTime(startDate)}</time>
								: t('radar.calendarDateRange', { start: formatTime(startDate), end: formatTime(endDate) })
						},
						{ key: 'period', title: t('radar.period'), render: (_, event) => t(`radar.${eventPeriod(event, today.toString())}`) }
					]}
				/>
			) : <Empty description={t('radar.noMatches')} />}
		</>
	);
}

export default function RadarCalendarPreview({ text, path }: { text: string; path: string }) {
	useSyncExternalStore(subscribeTime, timeSnapshot);
	const events = useMemo(() => parseRadarCalendar(text), [text]);
	return (
		<>
			<div className="radar-calendar-tools">
				{events === null && <Alert type="warning" showIcon title={t('radar.calendarPreviewError')} />}
				<details className="radar-calendar-source">
					<summary>{t('radar.calendarSource')}</summary>
					<pre className="radar-output" role="region" tabIndex={0} aria-label={t('radar.fileContents', { path })}>
						<code>{text}</code>
					</pre>
				</details>
			</div>
			{events?.length ? <ChallengeView events={events} /> : events && <Empty description={t('radar.calendarEmpty')} />}
		</>
	);
}
