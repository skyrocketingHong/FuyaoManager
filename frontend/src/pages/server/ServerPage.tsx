import { useEffect, useState, type ReactNode } from 'react';
import { Alert, Empty, Progress, Switch } from 'antd';
import { RefreshButton, RetryButton } from 'manager-ui/buttons';
import { Panel, TablePanel } from 'manager-ui/cards';
import { PageTabs, usePageHeader } from 'manager-ui/forms';
import { PageLoading, StatusTag } from 'manager-ui/indicators';
import { DataTable, compareTableValues } from 'manager-ui/tables';
import { useAdminQuery } from '../../lib/admin/requests';
import { bytes, timeText } from '../../lib/admin/presentation';
import { api } from '../../lib/api/client';
import type { components } from '../../lib/api/schema';
import { i18nSnapshot, t } from '../../lib/i18n';
import { queryChoice, usePageQuery } from '../../lib/navigation/query';
import StoragePage from './StoragePage';
import './server.css';

type Snapshot = components['schemas']['HostSnapshot'];
const load = (signal: AbortSignal) =>
	api<Snapshot>('GET', '/api/v1/admin/server', { signal }).then((r) => r.data);

function elapsed(seconds?: number) {
	if (seconds == null) return t('host.unavailable');
	const days = Math.floor(seconds / 86400);
	const clock = [3600, 60, 1]
		.map((unit, index) => String(Math.floor(seconds / unit) % (index ? 60 : 24)).padStart(2, '0'))
		.join(':');
	return days ? t('host.days', { count: days }) + ' ' + clock : clock;
}

function Facts({ entries }: { entries: [string, ReactNode][] }) {
	return (
		<dl className="server-facts">
			{entries.map(([key, value]) => (
				<div key={key}>
					<dt>{key}</dt>
					<dd>{value ?? t('host.unavailable')}</dd>
				</div>
			))}
		</dl>
	);
}

function diskUsage({ used, available }: Snapshot['disks'][number]) {
	return used + available ? (used * 100) / (used + available) : undefined;
}

function Usage({ value, label }: { value?: number; label: string }) {
	return value == null ? (
		<span className="subtle">{t('host.unavailable')}</span>
	) : (
		<Progress
			aria-label={label}
			percent={Math.round(value * 10) / 10}
			size="small"
			status="normal"
			strokeColor={value > 90 ? 'var(--status-warning)' : 'var(--primary)'}
		/>
	);
}

function Memory({ total, free, label }: { total?: number; free?: number; label: string }) {
	if (total === 0) return <span className="subtle">{t('host.swapOff')}</span>;
	const used = total != null && free != null && free <= total ? total - free : undefined;
	return (
		<>
			<Usage label={label} value={used != null && total ? (used * 100) / total : undefined} />
			<Facts
				entries={[
					[t('host.capacity'), bytes(total)],
					[t('host.used'), bytes(used)],
					[t('host.available'), bytes(free)]
				]}
			/>
		</>
	);
}

function Metrics({ data }: { data: Snapshot }) {
	const rate = (value?: number) => (value == null ? t('host.unavailable') : bytes(value) + '/s');
	return (
		<>
			<div className="server-grid">
				<Panel flush={false} title={t('host.cpu')}>
					<Usage label={t('host.cpu')} value={data.cpuPercent} />
					<Facts
						entries={[
							[t('host.cores'), data.logicalCPUs],
							[t('host.load'), data.load?.map((n) => n.toFixed(2)).join(' / ')],
							[t('host.cpu'), data.cpuModel]
						]}
					/>
				</Panel>
				<Panel flush={false} title={t('host.memory')}>
					<Memory total={data.memoryTotal} free={data.memoryAvailable} label={t('host.memory')} />
				</Panel>
				<Panel flush={false} title={t('host.swap')}>
					<Memory total={data.swapTotal} free={data.swapFree} label={t('host.swap')} />
				</Panel>
			</div>
			<TablePanel title={t('host.disk')}>
				<DataTable<Snapshot['disks'][number]>
					pagination={false}
					rowKey={(row) => row.roles.join('/')}
					dataSource={data.disks}
					scroll={{ x: 820 }}
					scrollLabel={t('host.disk')}
					columns={[
						{
							title: t('host.filesystem'),
							dataIndex: 'roles',
							width: 220,
							render: (_, row) => (
								<div className="tag-group">
									{row.roles.map((role) => (
										<StatusTag key={role} kind="neutral">
											{t(`host.roles.${role}`)}
										</StatusTag>
									))}
									{row.total > 0 && row.available < row.total / 10 && (
										<StatusTag kind="warning">{t('host.pressure')}</StatusTag>
									)}
									{row.files > 0 && row.freeFiles < row.files / 10 && (
										<StatusTag kind="warning">{t('host.inodePressure')}</StatusTag>
									)}
								</div>
							)
						},
						{
							title: t('host.usage'),
							sorter: (a, b) => compareTableValues(diskUsage(a), diskUsage(b)),
							width: 180,
							render: (_, row) => <Usage label={t('host.usage')} value={diskUsage(row)} />
						},
						{ title: t('host.capacity'), dataIndex: 'total', render: bytes },
						{ title: t('host.used'), dataIndex: 'used', render: bytes },
						{ title: t('host.available'), dataIndex: 'available', render: bytes },
						{
							title: t('host.files'),
							dataIndex: 'freeFiles',
							width: 132,
							render: (_, row) =>
								row.files
									? row.freeFiles.toLocaleString(i18nSnapshot().locale)
									: t('host.unavailable')
						}
					]}
				/>
			</TablePanel>
			<div className="server-grid">
				<Panel flush={false} title={t('host.system')}>
					<Facts
						entries={[
							[t('host.os'), data.os ?? data.platform],
							[t('host.kernel'), data.kernel],
							[t('host.arch'), data.architecture],
							[t('host.uptime'), elapsed(data.uptime)]
						]}
					/>
				</Panel>
				<Panel flush={false} title={t('host.process')}>
					<Facts
						entries={[
							[t('host.uptime'), elapsed(data.processUptime)],
							[t('host.resident'), bytes(data.rss)],
							[t('host.heap'), bytes(data.heapBytes)],
							['Go', data.goVersion],
							['GOMAXPROCS', data.maxProcs],
							['Goroutines', data.goroutines]
						]}
					/>
				</Panel>
				<Panel flush={false} title="cgroup v2">
					<Facts
						entries={[
							[t('host.groupMemory'), bytes(data.groupMemory)],
							[t('host.limit'), bytes(data.groupMemoryLimit)],
							[t('host.cpuLimit'), data.groupCPUs]
						]}
					/>
				</Panel>
			</div>
			<TablePanel title={t('host.network')}>
				<DataTable<Snapshot['networks'][number]>
					rowKey="name"
					dataSource={data.networks}
					pagination={false}
					scroll={{ x: 700 }}
					scrollLabel={t('host.network')}
					locale={{ emptyText: <Empty description={t('host.unavailable')} /> }}
					columns={[
						{ title: t('host.device'), dataIndex: 'name' },
						{ title: t('host.receiveRate'), dataIndex: 'receiveRate', render: rate },
						{ title: t('host.sendRate'), dataIndex: 'sendRate', render: rate },
						{ title: t('host.received'), dataIndex: 'received', render: bytes },
						{ title: t('host.sent'), dataIndex: 'sent', render: bytes }
					]}
				/>
			</TablePanel>
		</>
	);
}

export default function ServerPage() {
	const [params, setParams] = usePageQuery();
	const tabs = ['overview', 'images', 'releases'] as const;
	const tab = queryChoice(params, 'tab', tabs, 'overview');
	const leading = (
		<PageTabs
			value={tab}
			ariaLabel={t('nav.server')}
			options={tabs.map((value) => ({ value, label: t(`storage.${value}`) }))}
			onChange={(value) => setParams({ tab: value === 'overview' ? null : value })}
		/>
	);
	const header = usePageHeader({ leading });
	return (
		<>
			{!header && leading}
			{tab === 'overview' ? <Overview /> : <StoragePage key={tab} kind={tab} />}
		</>
	);
}

function Overview() {
	const { data, error, loading, reload } = useAdminQuery(load, { retainOnError: true });
	const [auto, setAuto] = useState(true);
	useEffect(() => {
		if (!auto || loading || error) return;
		const timer = window.setTimeout(() => {
			if (!document.hidden) reload();
		}, 5000);
		const visible = () => {
			if (!document.hidden) reload();
		};
		document.addEventListener('visibilitychange', visible);
		return () => {
			window.clearTimeout(timer);
			document.removeEventListener('visibilitychange', visible);
		};
	}, [auto, loading, error, reload, data]);
	const actions = (
		<div className="control-group">
			<label className="control-group">
				<Switch checked={auto} onChange={setAuto} aria-label={t('host.auto')} />
				{t('host.auto')}
			</label>
			<RefreshButton disabled={loading} onClick={reload} />
		</div>
	);
	const content = data && (
		<span className="subtle">{t('host.fresh', { time: timeText(data.sampledAt) })}</span>
	);
	const header = usePageHeader({ content, actions });
	return (
		<div className="page-stack server-page">
			{!header && (
				<div className="table-panel-header">
					{content}
					{actions}
				</div>
			)}
			{error && (
				<Alert
					type="error"
					showIcon
					title={t(error)}
					description={data ? t('host.stale') : undefined}
					action={<RetryButton disabled={loading} onClick={reload} />}
				/>
			)}
			{data ? (
				<>
					<span className="subtle">{t('host.scope')}</span>
					<Metrics data={data} />
				</>
			) : (
				loading && <PageLoading />
			)}
		</div>
	);
}
