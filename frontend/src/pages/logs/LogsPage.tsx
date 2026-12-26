import { queryChoice, queryValue, usePageQuery } from '../../lib/navigation/query';
// Generic table, filters and inline detail anatomy from robot-platform's
// modules/frontend-logs/ui/src/LogsPage.tsx.
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { allowSitePage } from '../../lib/navigation/workspace';
import { siteListSnapshot, subscribeSiteList } from '../../lib/sites/site-list';
import type { Site } from '../../lib/api/management';
import { Link } from 'react-router-dom';
import { Alert, Button, DatePicker, Empty, Input, Select, Space } from 'antd';
import { timeText } from '../../lib/admin/presentation';
import { RefreshButton, RetryButton } from 'manager-ui/buttons';
import { TablePanel } from 'manager-ui/cards';
import { usePageHeader } from 'manager-ui/forms';
import { PageLoading, StatusTag as Tag, VersionText } from 'manager-ui/indicators';
import { DataTable } from 'manager-ui/tables';
import { useAdminBatches } from '../../lib/admin/requests';
import { auditLabels, changeValueText, operationText } from '../../lib/admin/presentation';
import { t } from '../../lib/i18n/index';
import { listAudit, queryString, type AuditEvent, type AuditPage } from '../../lib/api/admin';
import { selectedTableSort, sortColumn, type TableSort } from '../../lib/table-sort';
import { parseBrowserTimestamp } from '../../lib/time/index';
import { fromPickerInstant, toPickerInstant } from '../../lib/time/picker';
import { Temporal } from '../../lib/time/temporal';
import './logs.css';

const entriesOf = (data: AuditPage) => data.entries;
const entryKey = (event: AuditEvent) => event.id;

function operationLink(event: AuditEvent, sites: Site[]) {
	const route = event.route;
	if (route.startsWith('/api/v1/admin/updates')) return '/updates?tab=activity';
	if (route.startsWith('/api/v1/admin/caddy/apps')) return '/caddy';
	if (route.startsWith('/api/v1/admin/server')) return '/server';
	if (route.startsWith('/api/v1/admin/services/apple-watch-challenge-radar')) return '/services/apple-watch-challenge-radar';
	if (route.startsWith('/api/v1/admin/users')) {
		return event.resourceId ? '/users?user=' + encodeURIComponent(event.resourceId) : '/users';
	}
	if (route.startsWith('/api/v1/content/amap')) return '/integrations?tab=map';
	if (route.startsWith('/api/v1/content/ai')) return '/integrations?tab=ai';
	const resource = ['posts', 'albums', 'friends', 'footprints'].find((key) => route.includes('/' + key));
	if (!event.siteId) return resource && route.startsWith('/api/v1/content/') ? '/content/' + resource : null;
	const site = sites.find((entry) => entry.siteId === event.siteId);
	if (!site) return null;
	const base = '/sites/' + encodeURIComponent(site.siteId);
	const id = event.resourceId && event.resourceId !== event.siteId ? encodeURIComponent(event.resourceId) : '';
	if (allowSitePage(site, 'site.releases')) {
		if (event.operation === 'deploySelectedTheme' && id) return base + '/releases?task=' + id;
		if (route.includes('/releases')) return base + '/releases' + (id ? '?releaseId=' + id : '');
		if (route.includes('/builds') || event.operation === 'uploadStaticPackage')
			return base + '/releases?tab=activity' + (id ? '&buildId=' + id : '');
	}
	if (route.includes('/theme') && allowSitePage(site, 'site.theme')) return base + '/releases?tab=theme';
	if (resource && allowSitePage(site, 'site.' + resource)) return base + '/' + resource;
	if (route.includes('/caddy') && allowSitePage(site, 'site.caddy')) return base + '/caddy';
	if (route.includes('/settings') && allowSitePage(site, 'site.settings')) return base + '/settings';
	if (route.includes('/content-sources') && allowSitePage(site, 'site.sources')) return base + '/content-sources';
	if (route.includes('/public-page') && allowSitePage(site, 'site.public-page')) return base + '/public-page';
	return base;
}

function recordDetail(event: AuditEvent) {
	const field = event.details?.field;
	const facts = [
		[t('admin.username'), event.details?.targetUsername],
		...(field
			? [
					[t('audit.before'), changeValueText(field, event.details?.before)],
					[t('audit.after'), changeValueText(field, event.details?.after)]
				]
			: []),
		[t('audit.sessionId'), event.details?.sessionId],
		[t('admin.passkeyId'), event.details?.passkeyId],
		[t('audit.eventId'), event.id],
		[t('audit.operation'), event.operation],
		[t('audit.actorId'), event.actorId],
		[t('admin.sites'), event.siteId]
	].filter(([, value]) => value !== undefined && value !== null && value !== '');
	return (
		<dl className="log-record-detail" aria-label={t('audit.recordDetail')}>
			{facts.map(([label, value]) => (
				<div key={label}>
					<dt>{label}</dt>
					<dd><VersionText>{value}</VersionText></dd>
				</div>
			))}
			<div>
				<dt>{t('audit.route')}</dt>
				<dd><VersionText>{event.method} {event.route}</VersionText></dd>
			</div>
		</dl>
	);
}

function recordSummary(event: AuditEvent, sites: Site[]) {
	const field = event.details?.field;
	const target = operationLink(event, sites);
	return (
		<div className="log-summary">
			<span>{field ? `${changeValueText(field, event.details?.before)} → ${changeValueText(field, event.details?.after)}` : `${event.method} ${event.route}`}</span>
			<span className="subtle">HTTP {event.status}</span>
			{target && <Link to={target}>{t('audit.openResource')}</Link>}
		</div>
	);
}

export default function LogsPage() {
	const { sites } = useSyncExternalStore(subscribeSiteList, siteListSnapshot);
	const [url, setURL] = usePageQuery();
	const q = (queryValue(url, 'q') ?? '').slice(0, 128);
	const actor = (queryValue(url, 'actor') ?? '').slice(0, 128);
	const [search, setSearch] = useState(q);
	const [actorInput, setActorInput] = useState(actor);
	const operation = (queryValue(url, 'operation') ?? '').slice(0, 128);
	const outcome = queryChoice(url, 'outcome', ['success', 'failure', ''], '');
	const from = parseBrowserTimestamp(queryValue(url, 'from'));
	const until = parseBrowserTimestamp(queryValue(url, 'until'));
	const range = from && until && Temporal.Instant.compare(from, until) < 0 ? { from, until } : null;
	const pageSize = Number(queryChoice(url, 'size', ['25', '50', '100', '200'], '50'));
	const field = queryValue(url, 'sort');
	const direction = queryValue(url, 'order');
	const ordering: TableSort | undefined = field && ['createdAt', 'actorName', 'operation', 'resourceId', 'outcome', 'status', 'peerIp'].includes(field) &&
		(direction === 'asc' || direction === 'desc') ? { field, direction } : undefined;
	useEffect(() => setSearch(q), [q]);
	useEffect(() => setActorInput(actor), [actor]);
	useEffect(() => {
		if (search === q && actorInput === actor) return;
		const timer = setTimeout(() => {
			setURL({ q: search, actor: actorInput }, true);
		}, 250);
		return () => clearTimeout(timer);
	}, [search, actorInput, q, actor, setURL]);
	const params = queryString({
		q,
		actor,
		operation,
		outcome,
		pageSize,
		sort: ordering?.field,
		order: ordering?.direction,
		from: range?.from.toString(),
		until: range?.until.toString()
	});
	const load = useCallback((page: number, signal: AbortSignal) => listAudit(`${params}&page=${page}`, signal), [params]);
	const query = useAdminBatches(params, load, entriesOf, entryKey);
	const entries = query.rows;
	const hasFilters = Boolean(q || actor || operation || outcome || range);
	const clearFilters = () => {
		setSearch('');
		setActorInput('');
		setURL({ q: null, actor: null, operation: null, outcome: null, from: null, until: null });
	};
	const operations = [...new Set([...Object.keys(auditLabels), ...(query.data?.operations ?? [])])];
	const filters = (
		<>
			<Select
				aria-label={t('audit.operation')}
				placeholder={t('audit.operation')}
				allowClear
				showSearch={{ optionFilterProp: 'label' }}
				value={operation || undefined}
				options={operations.map((value) => ({ value, label: operationText(value) }))}
				onChange={(value) => {
					setURL({ operation: value });
				}}
			/>
			<Select
				aria-label={t('audit.outcome')}
				placeholder={t('audit.outcome')}
				allowClear
				value={outcome || undefined}
				options={[
					{ value: 'success', label: t('audit.success') },
					{ value: 'failure', label: t('audit.failure') }
				]}
				onChange={(value) => {
					setURL({ outcome: value });
				}}
			/>
			<Input
				aria-label={t('audit.actor')}
				placeholder={t('audit.actor')}
				allowClear
				maxLength={128}
				value={actorInput}
				onChange={(event) => setActorInput(event.target.value)}
				onPressEnter={() => {
					setURL({ q: search, actor: actorInput });
				}}
			/>
			<Input
				aria-label={t('audit.search')}
				placeholder={t('audit.search')}
				allowClear
				maxLength={128}
				value={search}
				onChange={(event) => setSearch(event.target.value)}
				onPressEnter={() => {
					setURL({ q: search, actor: actorInput });
				}}
			/>
			<DatePicker.RangePicker
				aria-label={t('audit.timeRange')}
				showTime
				value={range ? [toPickerInstant(range.from), toPickerInstant(range.until)] : null}
				onChange={(value) => {
					setURL({
						from: value?.[0] ? fromPickerInstant(value[0], from).toString() : null,
						until: value?.[1] ? fromPickerInstant(value[1], until).toString() : null
					});
				}}
			/>
		</>
	);
	const actions = (
		<RefreshButton onClick={query.reload} loading={query.loading} />
	);
	const header = usePageHeader({
		content: <div className="topbar-log-content">{filters}</div>,
		actions
	});
	return (
		<div className="page-stack page-stack--fill"><TablePanel className="fill-height">
			{!header && (
				<div className="panel-body">
					<div className="control-group">
						{filters}
						{actions}
					</div>
				</div>
			)}
			{query.error && (
				<Alert
					type="error"
					showIcon
					title={t(query.error)}
					description={query.data && t('common.staleData')}
					action={<RetryButton onClick={query.retry} />}
				/>
			)}
			<DataTable<AuditEvent>
				className="operation-logs-table"
				scrollLabel={t('nav.logs')}
				manualSorting
				styles={{ content: { overflowY: 'auto' } }}
				scroll={{ x: 1540 }}
				rowKey="id"
				dataSource={entries}
				expandable={{ expandedRowRender: recordDetail, showExpandAll: true }}
				locale={{
					expandAll: t('audit.expandLoaded'),
					collapseAll: t('audit.collapseLoaded'),
					emptyText: query.loading && !query.data ? (
						<PageLoading spec="section" label={t('common.loading')} />
					) : query.error && !query.data ? null : (
						<Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('audit.empty')}>
							{hasFilters && <Button onClick={clearFilters}>{t('common.clearFilters')}</Button>}
						</Empty>
					)
				}}
				onChange={(_, __, sorter, extra) => {
					if (extra.action === 'sort') {
						const next = selectedTableSort(sorter);
						setURL({ sort: next?.field, order: next?.direction });
					}
				}}
				pagination={false}
				loadMore={{
					active: query.hasMore && !query.error,
					loading: query.loading,
					onLoad: query.loadMore,
					scrollLabel: t('nav.logs')
				}}
				columns={[
					{ title: t('audit.time'), dataIndex: 'createdAt', width: 164, ...sortColumn('createdAt', ordering), render: timeText },
					{ title: t('audit.actor'), dataIndex: 'actorName', width: 176, className: 'cell-nowrap', ...sortColumn('actorName', ordering), render: (value: string) => <VersionText>{value || t('audit.anonymous')}</VersionText> },
					{ title: t('audit.operation'), dataIndex: 'operation', width: 160, ...sortColumn('operation', ordering), render: (value: string) => <span className="log-operation">{operationText(value)}</span> },
					{ title: t('audit.target'), width: 190, ...sortColumn('resourceId', ordering), render: (_, event) => <Space orientation="vertical" size={0}>
						{event.details?.targetUsername && <VersionText>{event.details.targetUsername}</VersionText>}
						<VersionText>{event.resourceId || t('admin.never')}</VersionText>
					</Space> },
					{ title: t('audit.outcome'), dataIndex: 'outcome', width: 100, ...sortColumn('outcome', ordering), render: (value: string) => <Tag tone={value === 'success' ? 'success' : 'danger'}>{t(value === 'success' ? 'audit.success' : 'audit.failure')}</Tag> },
					{ title: t('audit.recordDetail'), render: (_, event) => recordSummary(event, sites) },
					{ title: t('audit.peer'), dataIndex: 'peerIp', width: 175, ...sortColumn('peerIp', ordering), render: (value: string) => <VersionText className="log-address">{value || t('admin.never')}</VersionText> }
				]}
			/>
		</TablePanel></div>
	);
}
