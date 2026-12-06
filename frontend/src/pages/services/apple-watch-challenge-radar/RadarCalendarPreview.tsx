import { useMemo, useSyncExternalStore } from 'react';
import { Alert, Empty } from 'antd';
import DataTable from '../../../components/DataTable';
import { t } from '../../../lib/i18n/index';
import { formatTime, subscribeTime, timeSnapshot } from '../../../lib/time/index';
import { parseRadarCalendar, type RadarCalendarEvent } from './radarCalendar';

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
			{events?.length ? (
				<DataTable<RadarCalendarEvent>
					dataSource={events}
					rowKey="uid"
					pagination={{ pageSize: 20, showSizeChanger: false, hideOnSinglePage: true }}
					expandable={{
						rowExpandable: (event) => !!event.description,
						expandedRowRender: (event) => (
							<p className="radar-calendar-description">{event.description}</p>
						)
					}}
					columns={[
						{
							key: 'summary', dataIndex: 'summary', rowScope: 'row', title: t('radar.calendarChallenge')
						},
						{
							key: 'startDate', dataIndex: 'startDate', title: t('radar.calendarDate'),
							width: '35%', defaultSortOrder: 'descend',
							render: (_, { startDate, endDate }) => startDate === endDate
								? <time dateTime={startDate}>{formatTime(startDate)}</time>
								: t('radar.calendarDateRange', { start: formatTime(startDate), end: formatTime(endDate) })
						}
					]}
				/>
			) : events && <Empty description={t('radar.calendarEmpty')} />}
		</>
	);
}
