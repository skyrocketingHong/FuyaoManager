import { useCallback, useEffect, useRef } from 'react';
import { Alert, Button, Descriptions, Empty, Select } from 'antd';
import { Link } from 'react-router-dom';
import { RefreshButton, RetryButton } from '../../../components/ActionButton';
import DataTable from '../../../components/DataTable';
import { PageTabs, usePageHeader } from '../../../components/PageHeader';
import PageLoading from '../../../components/PageLoading';
import { Panel, TablePanel } from '../../../components/Panel';
import StatusTag, { type StatusKind } from '../../../components/StatusTag';
import VersionText from '../../../components/VersionText';
import { useAdminMutation, useAdminQuery } from '../../../lib/admin/requests';
import { currentAuthGeneration } from '../../../lib/api/client';
import {
	manageRadar,
	readRadarFiles,
	readRadarLogs,
	readRadarStatus,
	type RadarAction,
	type RadarLogSource,
	type RadarStatus
} from '../../../lib/api/radar';
import { i18nSnapshot, t, type MessageKey } from '../../../lib/i18n/index';
import { queryChoice, queryValue, usePageQuery } from '../../../lib/navigation/query';
import { useConfirmDialog } from '../../../lib/ui/confirmation';
import { useFeedback } from '../../../lib/ui/feedback';
import RadarCalendarPreview from './RadarCalendarPreview';
import './radar.css';

const sections = ['overview', 'logs', 'files'] as const;
const logSources = ['runtime', 'deployment'] as const;
const stateTone: Record<RadarStatus['state'], StatusKind> = {
	unavailable: 'warning',
	not_deployed: 'neutral',
	running: 'success',
	stopped: 'neutral',
	restarting: 'info',
	failed: 'danger'
};
const deploymentTone: Record<RadarStatus['deployment'], StatusKind> = {
	idle: 'neutral',
	running: 'info',
	succeeded: 'success',
	failed: 'danger'
};

function ReadError({ error, stale, retry }: { error: MessageKey; stale: boolean; retry: () => void }) {
	return (
		<Alert
			type="warning"
			showIcon
			title={t(error)}
			description={stale && t('common.staleData')}
			action={<RetryButton onClick={retry} />}
		/>
	);
}

function RadarLogs({ source, changeSource }: { source: RadarLogSource; changeSource: (source: RadarLogSource) => void }) {
	const load = useCallback((signal: AbortSignal) => readRadarLogs(source, signal), [source]);
	const { data, error, loading, reload } = useAdminQuery(load, { retainOnError: true });
	const title = t(`radar.logs.${source}`);
	return (
		<Panel
			title={t('radar.logs')}
			actions={(
				<>
					<Select<RadarLogSource>
						aria-label={t('radar.logSource')}
						value={source}
						onChange={changeSource}
						options={logSources.map((value) => ({ value, label: t(`radar.logs.${value}`) }))}
					/>
					<RefreshButton onClick={reload} disabled={loading} />
				</>
			)}
			loading={loading && !data}
		>
			{error && <ReadError error={error} stale={!!data} retry={reload} />}
			{data?.truncated && <Alert type="info" showIcon title={t('radar.logsTruncated')} />}
			{data && (data.text ? (
				<pre className="radar-output" role="region" tabIndex={0} aria-label={title}>{data.text}</pre>
			) : <Empty description={t('radar.noLogs')} />)}
		</Panel>
	);
}

function downloadCalendar(path: string, text: string) {
	const href = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
	const link = document.createElement('a');
	link.href = href;
	link.download = path;
	link.click();
	setTimeout(() => URL.revokeObjectURL(href), 1000);
}

function RadarFiles({ path }: { path: string }) {
	const [params] = usePageQuery();
	const load = useCallback((signal: AbortSignal) => readRadarFiles(path, signal), [path]);
	const { data, error, loading, reload } = useAdminQuery(load, { retainOnError: true });
	const title = data?.path || path || t('radar.files');
	const calendarText = data?.text;
	const location = useRef<HTMLSpanElement>(null);
	const previousPath = useRef(path);
	useEffect(() => {
		if (path !== previousPath.current && document.activeElement === document.body) {
			location.current?.focus({ preventScroll: true });
		}
		previousPath.current = path;
	}, [path]);
	const heading = <span ref={location} className="radar-path" tabIndex={-1}>{title}</span>;
	const fileLocation = (next: string) => {
		const query = new URLSearchParams(params);
		if (next) query.set('path', next);
		else query.delete('path');
		return { search: `?${query}` };
	};
	const actions = (
		<>
			{path && <Link to={fileLocation('')}>{t('radar.allFiles')}</Link>}
			{data && typeof calendarText === 'string' && (
				<Button onClick={() => downloadCalendar(data.path, calendarText)}>
					{t('radar.calendarDownload')}
				</Button>
			)}
			<RefreshButton onClick={reload} disabled={loading} />
		</>
	);
	return (
		<TablePanel title={heading} actions={actions}>
			{error && <ReadError error={error} stale={!!data} retry={reload} />}
			{loading && !data && <PageLoading spec="section" />}
			{data?.entries.length ? (
				<DataTable
					dataSource={data.entries}
					rowKey="path"
					pagination={false}
					columns={[
						{
							key: 'name', dataIndex: 'name', title: t('radar.fileName'),
							render: (_, entry) => (
								<Link className="radar-path" to={fileLocation(entry.path)}>
									{entry.name}
								</Link>
							)
						},
						{
							key: 'size', dataIndex: 'size', title: t('radar.fileSize'), align: 'right',
							render: (_, entry) => entry.size === undefined ? null : t('radar.bytes', {
								count: entry.size.toLocaleString(i18nSnapshot().locale)
							})
						}
					]}
				/>
			) : data && calendarText ? (
				<RadarCalendarPreview key={data.path} path={data.path} text={calendarText} />
			) : data && (
				<div className="panel-body">
					<Empty description={t(data.text === '' ? 'radar.emptyFile' : 'radar.noFiles')} />
				</div>
			)}
		</TablePanel>
	);
}

export default function RadarServicePage() {
	const confirm = useConfirmDialog(currentAuthGeneration());
	const mutation = useAdminMutation();
	const feedback = useFeedback();
	const { data, error, loading, reload } = useAdminQuery(readRadarStatus, { retainOnError: true });
	const [params, setParams] = usePageQuery();
	const section = queryChoice(params, 'tab', sections, 'overview');
	const source = queryChoice(params, 'source', logSources, 'runtime');
	const path = queryValue(params, 'path') || '';
	const working = !!data?.operation || data?.deployment === 'running';
	const polling = working || data?.state === 'restarting';
	useEffect(() => {
		if (!polling || loading || mutation.busy) return;
		const timer = window.setTimeout(reload, 2500);
		return () => window.clearTimeout(timer);
	}, [polling, loading, mutation.busy, reload]);

	const run = async (action: RadarAction) => {
		await mutation.run(() => manageRadar(action), () => feedback.info(t('radar.accepted')));
		reload();
	};
	const request = (action: RadarAction) => {
		if (action === 'start') {
			void run(action);
			return;
		}
		void confirm({
			title: t(`radar.confirm.${action}`),
			content: t(`radar.impact.${action}`),
			okText: t(`radar.action.${action}`),
			cancelText: t('common.cancel'),
			okButtonProps: { danger: action === 'stop' },
			onOk: () => run(action)
		});
	};
	const locked = loading || !!error || mutation.busy || working;
	const deploy = data?.configured && data.state !== 'unavailable' && !!data.stagedImage;
	const start = data?.configured && data.state === 'stopped';
	const restart = data?.configured && (data.state === 'running' || data.state === 'failed');
	const stop = restart || (data?.configured && data.state === 'restarting');
	const tabs = (
		<PageTabs
			value={section}
			ariaLabel={t('nav.radar')}
			options={sections.map((value) => ({ value, label: t(`radar.${value}`) }))}
			onChange={(value) => setParams({ tab: value === 'overview' ? null : value })}
		/>
	);
	const actions = (section === 'overview' || !data?.configured) && (
		<div className="control-group">
			<RefreshButton onClick={reload} disabled={loading || mutation.busy} />
			{deploy && (
				<Button type="primary" disabled={locked} onClick={() => request('deploy')}>
					{t('radar.action.deploy')}
				</Button>
			)}
			{start && <Button disabled={locked} onClick={() => request('start')}>{t('radar.action.start')}</Button>}
			{restart && <Button disabled={locked} onClick={() => request('restart')}>{t('radar.action.restart')}</Button>}
			{stop && <Button danger disabled={locked} onClick={() => request('stop')}>{t('radar.action.stop')}</Button>}
		</div>
	);
	const inHeader = usePageHeader({ content: tabs, actions });
	if (loading && !data) return <PageLoading />;
	return (
		<div className="page-stack">
			{!inHeader && <div className="table-panel-header">{tabs}{actions}</div>}
			{error && <ReadError error={error} stale={!!data} retry={reload} />}
			{mutation.error && (
				<Alert type="warning" showIcon title={t(mutation.error)} description={t('radar.checkStatus')} />
			)}
			{data && !data.configured && <Empty description={t('radar.notConfigured')} />}
			{data?.configured && section === 'overview' && (
				<Panel title={t('radar.status')}>
					<Descriptions column={{ xs: 1, sm: 2 }} items={[
						{ key: 'state', label: t('radar.container'), children: (
							<StatusTag kind={stateTone[data.state]}>{t(`radar.state.${data.state}`)}</StatusTag>
						) },
						{ key: 'deployment', label: t('radar.deployment'), children: (
							<StatusTag kind={deploymentTone[data.deployment]}>{t(`radar.deployment.${data.deployment}`)}</StatusTag>
						) },
						...(data.operation ? [{ key: 'operation', label: t('radar.operation'), children: (
							<span role="status">{t(`radar.pending.${data.operation}`)}</span>
						) }] : []),
						...(data.image ? [{ key: 'image', label: t('radar.image'), children: (
							<VersionText className="radar-path">{data.image}</VersionText>
						) }] : []),
						...(data.stagedImage ? [{ key: 'staged', label: t('radar.stagedImage'), children: (
							<VersionText className="radar-path">{data.stagedImage}</VersionText>
						) }] : [])
					]} />
				</Panel>
			)}
			{data?.configured && section === 'logs' && (
				<RadarLogs source={source} changeSource={(value) => setParams({ source: value === 'runtime' ? null : value })} />
			)}
			{data?.configured && section === 'files' && <RadarFiles path={path} />}
		</div>
	);
}
