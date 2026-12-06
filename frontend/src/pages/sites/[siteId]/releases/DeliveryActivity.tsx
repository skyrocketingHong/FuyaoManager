import { useCallback, useEffect, useMemo, useRef, useState, type Key } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, Button, Popover, Typography, type TableProps } from 'antd';
import { RefreshButton, RetryButton } from '../../../../components/ActionButton';
import DataTable from '../../../../components/DataTable';
import { useRefreshCurrentSite } from '../../../../components/layout/SiteBoundary';
import PageLoading from '../../../../components/PageLoading';
import { PageTabs, usePageHeader } from '../../../../components/PageHeader';
import { TablePanel } from '../../../../components/Panel';
import StatusTag from '../../../../components/StatusTag';
import VersionText from '../../../../components/VersionText';
import { timeText } from '../../../../lib/admin/presentation';
import { useAdminMutation, useAdminQuery } from '../../../../lib/admin/requests';
import { ApiError } from '../../../../lib/api/client';
import { parseContentTarget } from '../../../../lib/api/content-workflow';
import { artifactLabel, deploymentPending } from '../../../../lib/api/delivery';
import {
	canEditSite, createBuild, createRelease, getCurrentRelease, getSiteEdge, listBuilds, listReleases,
	rollbackRelease, type BuildTask, type Release, type Site
} from '../../../../lib/api/management';
import { t, type MessageKey } from '../../../../lib/i18n/index';
import { queryChoice, queryValue, usePageQuery } from '../../../../lib/navigation/query';
import { siteWorkspace } from '../../../../lib/navigation/workspace';
import { useConfirmDialog } from '../../../../lib/ui/confirmation';
import { useFeedback } from '../../../../lib/ui/feedback';
import BuildFailureDetail from '../delivery/BuildFailureDetail';
import DeployThemeButton from '../delivery/DeployThemeButton';
import StaticSiteActions from '../delivery/StaticSiteActions';
import { ArtifactStatus, useArtifactDeletion } from '../delivery/useArtifactDeletion';
import { useDeliveryPreview } from '../delivery/useDeliveryPreview';

type ReleaseRow = { kind: 'release'; record: Release; key: string; createdAt: string; nested: boolean };
type DeliveryRow = ReleaseRow | {
	kind: 'build'; record: BuildTask; key: string; createdAt: string; children: ReleaseRow[];
};
type Artifact = BuildTask | Release;
const artifactFilters = ['all', 'ready', 'pending'] as const;
const buildKey = (id: string) => `build:${id}`;
const releaseKey = (id: string) => `release:${id}`;

const releaseStages: Record<string, MessageKey> = {
	'capability-check': 'releases.failureStage.capability-check',
	artifacts: 'releases.failureStage.artifacts',
	workspace: 'releases.failureStage.workspace',
	'release-metadata': 'releases.failureStage.release-metadata',
	persist: 'releases.failureStage.persist'
};

function failureDetail(failure: NonNullable<Release['failure']>) {
	const stage = Object.hasOwn(releaseStages, failure.stage) ? t(releaseStages[failure.stage]) : failure.stage;
	return [
		stage,
		failure.message,
		failure.missingArtifacts?.length && `${t('releases.failureMissing.artifacts')}: ${failure.missingArtifacts.join(', ')}`,
		failure.missingCapabilities?.length && `${t('releases.failureMissing.capabilities')}: ${failure.missingCapabilities.join(', ')}`,
		failure.missingUrlConventions?.length && `${t('releases.failureMissing.urlConventions')}: ${failure.missingUrlConventions.join(', ')}`
	].filter(Boolean).join(' · ');
}

function releaseStatus(release: Release, currentId?: string) {
	if (release.artifactState && release.artifactState !== 'available')
		return <ArtifactStatus state={release.artifactState} />;
	const status = release.id === currentId ? 'live' : release.status === 'live' ? 'superseded' : release.status;
	return <StatusTag kind={status === 'live' ? 'success' : status === 'failed' ? 'danger' : 'neutral'}>
		{t(`releases.status.${status}`)}
	</StatusTag>;
}

function buildStatus(build: BuildTask) {
	if (build.artifactState && build.artifactState !== 'available') return <ArtifactStatus state={build.artifactState} />;
	return (
		<StatusTag kind={build.status === 'succeeded' ? 'success' : build.status === 'failed' ? 'danger' : build.status === 'running' ? 'info' : 'neutral'}>
			{t(`builds.status.${build.status}`)}
		</StatusTag>
	);
}

function recordDetails(row: DeliveryRow) {
	const record = row.record;
	const digests = record.inputDigests;
	const digest = row.kind === 'build' && row.record.artifactKind === 'static_package' ? row.record.sourceDigest
		: digests && 'contentDigest' in digests ? digests.contentDigest : null;
	return (
		<div className="version-facts">
			<Typography.Text code copyable={{ text: record.id }}>{record.id}</Typography.Text>
			{row.kind === 'build' && row.record.theme && (
				<>
					<span>{t('builds.siteSettingsRevision')} · {row.record.siteSettingsRevision}</span>
					<span>{t('builds.themeRevision')} · {row.record.themeSelectionRevision}</span>
				</>
			)}
			{digest && <><span>{t('builds.inputDigests')}</span><VersionText>{digest}</VersionText></>}
			{row.kind === 'release' && row.record.reasons.length > 0 && (
				<span>{t('releases.reasons')} · {row.record.reasons.join(', ')}</span>
			)}
		</div>
	);
}

function groupRecords(builds: BuildTask[], releases: Release[]): DeliveryRow[] {
	const groups = new Map(builds.map((record) => [record.id, {
		kind: 'build' as const, record, key: buildKey(record.id), createdAt: record.createdAt, children: [] as ReleaseRow[]
	}]));
	const orphaned: ReleaseRow[] = [];
	for (const record of releases) {
		const parent = groups.get(record.buildId);
		const row = { kind: 'release' as const, record, key: releaseKey(record.id), createdAt: record.createdAt, nested: !!parent };
		if (parent) parent.children.push(row);
		else orphaned.push(row);
	}
	return [...groups.values(), ...orphaned].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

async function loadHistory(siteId: string, signal: AbortSignal) {
	const [releases, active] = await Promise.all([
		listReleases(siteId, signal),
		getCurrentRelease(siteId, signal).catch((error: unknown) => {
			if (error instanceof ApiError && error.code === 'no_live_release') return null;
			throw error;
		})
	]);
	const current = active?.release.siteId === siteId ? active : null;
	const history = releases.filter((release) => release.siteId === siteId);
	if (current && !history.some((release) => release.id === current.release.id)) history.unshift(current.release);
	return { releases: history, current };
}

export default function DeliveryActivity({ site }: { site: Site }) {
	const { siteId } = site;
	const navigate = useNavigate();
	const refreshSite = useRefreshCurrentSite();
	const [params, setParams] = usePageQuery();
	const target = parseContentTarget(params);
	const taskId = queryValue(params, 'task');
	const buildId = taskId ?? queryValue(params, 'buildId') ?? queryValue(params, 'build');
	const releaseId = queryValue(params, 'releaseId');
	const focused = Boolean(buildId || releaseId);
	const filter = queryChoice(params, 'filter', artifactFilters, 'all');
	const [expanded, setExpanded] = useState<Key[]>([]);
	const workspace = siteWorkspace(site);
	const deployTarget = !!target && params.get('tab') !== 'builds';
	const editable = canEditSite(site);

	const loadBuilds = useCallback(async (signal: AbortSignal) =>
		(await listBuilds(siteId, signal)).filter((build) => build.siteId === siteId), [siteId]);
	const builds = useAdminQuery(loadBuilds, { retainOnError: true });
	const readHistory = useCallback((signal: AbortSignal) => loadHistory(siteId, signal), [siteId]);
	const history = useAdminQuery(readHistory, { enabled: builds.data !== null, retainOnError: true });
	const reloadBuilds = builds.reload;
	const reloadHistory = history.reload;

	const loadEdge = useCallback((signal: AbortSignal) => getSiteEdge(siteId, signal), [siteId]);
	const edge = useAdminQuery(loadEdge, { enabled: !site.workspace });
	const deployable = site.workspace?.deployable ?? (edge.data?.site?.siteId === siteId && edge.data.isolated === false);
	const current = history.data?.current;
	const currentId = current?.release.id;
	const previousRelease = useRef<string | null | undefined>(undefined);
	useEffect(() => {
		if (!history.data) return;
		const nextId = currentId ?? null;
		if (previousRelease.current !== undefined && previousRelease.current !== nextId) refreshSite?.();
		previousRelease.current = nextId;
	}, [currentId, history.data, refreshSite]);

	const previousReceipts = useRef<string | undefined>(undefined);
	useEffect(() => {
		if (!builds.data) return;
		// Terminal receipts follow the release transaction. Refresh history then
		// instead of probing the published origin on every preview or build poll.
		const receipts = builds.data.flatMap((build) => build.deploymentStatus && !deploymentPending(build)
			? [`${build.id}:${build.deploymentStatus}:${build.deploymentReleaseId ?? ''}`] : []).sort().join('|');
		if (previousReceipts.current !== undefined && previousReceipts.current !== receipts) reloadHistory();
		previousReceipts.current = receipts;
	}, [builds.data, reloadHistory]);

	const active = builds.data?.some((build) => (
		build.status === 'running' || build.status === 'queued' || build.previewActive || deploymentPending(build)
	));
	useEffect(() => {
		if (!active || builds.loading) return;
		const timer = window.setTimeout(reloadBuilds, 3000);
		return () => window.clearTimeout(timer);
	}, [active, builds.data, builds.loading, reloadBuilds]);

	const rows = useMemo(() => groupRecords(builds.data ?? [], history.data?.releases ?? []),
		[builds.data, history.data]);
	const loaded = builds.data !== null || history.data !== null;
	const loading = builds.loading || (builds.data !== null && history.loading);
	const error = builds.error ?? history.error;
	const releaseUnavailable = !!error || !history.data || history.loading;
	function reload() {
		reloadBuilds();
		reloadHistory();
	}

	const feedback = useFeedback();
	const preview = useDeliveryPreview(site, reloadBuilds);
	const confirm = useConfirmDialog(siteId);
	const submission = useAdminMutation();
	useEffect(() => {
		if ([builds.error, history.error, edge.error, submission.error].includes('error.unauthenticated')) navigate('/login');
	}, [builds.error, history.error, edge.error, submission.error, navigate]);

	function focusBuild(id: string) {
		setParams({ tab: 'activity', buildId: id, build: null, task: null, releaseId: null, filter: null });
		reloadBuilds();
	}

	function confirmRelease(row: DeliveryRow) {
		const { record } = row;
		const rollback = row.kind === 'release';
		const label = t(rollback ? 'releases.rollback' : 'releases.publish');
		void confirm({
			title: label,
			okText: label,
			cancelText: t('common.cancel'),
			okButtonProps: { danger: !!rollback },
			content: (
				<div className="version-facts">
					<VersionText>{artifactLabel(record)}</VersionText>
					<VersionText>{record.id}</VersionText>
					<span>{t(rollback ? 'releases.rollbackConfirm' : 'delivery.publishConfirm')}</span>
				</div>
			),
			onOk: async () => {
				await submission.run(async () => {
					if (rollback) return rollbackRelease(siteId, record.id);
					try {
						return await createRelease(siteId, { buildId: record.id, reasons: ['manual'] });
					} catch (cause) {
						const failed = cause instanceof ApiError ? cause.body as Partial<Release> | undefined : undefined;
						if (failed?.status === 'failed' && failed.failure) return failed;
						throw cause;
					}
				}, (release) => {
					if (release.failure) feedback.error(t('releases.publishFailed', { detail: failureDetail(release.failure) }));
					const key = buildKey(row.kind === 'build' ? record.id : row.record.buildId);
					setExpanded((keys) => keys.includes(key) ? keys : [...keys, key]);
					reloadHistory();
				});
			}
		});
	}

	const focusedRows = rows.filter((row) => {
		if (releaseId) return row.kind === 'release' ? row.record.id === releaseId : row.children.some((child) => child.record.id === releaseId);
		if (buildId) return row.kind === 'build' && row.record.id === buildId && (!taskId || !!row.record.deploymentStatus);
		return true;
	});
	const visible = focusedRows.filter((row) => {
		if (filter === 'all' || focused) return true;
		const matches = (record: Artifact) => filter === 'pending'
			? record.artifactState === 'deleting' || record.artifactState === 'deleted'
			: (record.artifactState ?? 'available') === 'available' && ['succeeded', 'live', 'superseded'].includes(record.status);
		return matches(row.record) || (row.kind === 'build' && row.children.some(({ record }) => matches(record)));
	});
	const focusParent = visible.find((row) => releaseId && row.kind === 'build');
	const focusKey = focusParent?.key;
	useEffect(() => {
		if (focusKey) setExpanded((keys) => keys.includes(focusKey) ? keys : [...keys, focusKey]);
	}, [focusKey]);

	const releaseRows = visible.flatMap((row) => row.kind === 'release' ? [row.record] : row.children.map(({ record }) => record))
		.filter((record) => record.id !== currentId);
	const buildRows = visible.flatMap((row) => row.kind === 'build' ? [row.record] : []);
	const buildDeletion = useArtifactDeletion(siteId, site.role === 'owner', 'builds', buildRows, reloadBuilds);
	const releaseDeletion = useArtifactDeletion(siteId, site.role === 'owner', 'releases', releaseRows, reloadHistory);
	const buildSelection = buildDeletion.selection;
	const releaseSelection = releaseDeletion.selection;
	const rowSelection: TableProps<DeliveryRow>['rowSelection'] = buildSelection && releaseSelection ? {
		hideSelectAll: true,
		selectedRowKeys: [
			...buildSelection.ids.map(buildKey),
			...releaseSelection.ids.map(releaseKey)
		],
		getCheckboxProps: (row) => {
			if (row.kind === 'build') return buildSelection.checkboxProps(row.record);
			const props = releaseSelection.checkboxProps(row.record);
			return { ...props, disabled: props.disabled || row.record.id === currentId };
		},
		onChange: (keys) => {
			const selected = new Set(keys);
			buildSelection.select(buildRows.filter((row) => selected.has(buildKey(row.id))).map(({ id }) => id));
			releaseSelection.select(releaseRows.filter((row) => selected.has(releaseKey(row.id))).map(({ id }) => id));
		}
	} : undefined;

	const filters = !focused && (
		<PageTabs ariaLabel={t('delivery.activity')} value={filter}
			options={artifactFilters.map((value) => ({ value, label: t(`artifacts.${value}`) }))}
			onChange={(value) => setParams({ filter: value === 'all' ? null : value })}
		/>
	);
	const actions = (
		<div className="control-group">
			<RefreshButton loading={loading} onClick={reload} />
			{(focused || target !== undefined) && <Button onClick={() => setParams({
				tab: 'activity', buildId: null, build: null, task: null, releaseId: null, filter: null,
				resource: null, scope: null, digest: null, postId: null
			})}>{t('delivery.allActivity')}</Button>}
			{(buildSelection?.ids.length || releaseSelection?.ids.length) ? (
				<Button onClick={() => { buildSelection?.clear(); releaseSelection?.clear(); }}>{t('artifacts.clear')}</Button>
			) : null}
			{buildDeletion.actions}
			{releaseDeletion.actions}
			{current?.originUrl && deployable && <Button href={current.originUrl} target="_blank" rel="noopener noreferrer">
				{t('releases.open')}
			</Button>}
			{editable && (workspace.staticPackageUpload || workspace.originalSiteRestorable) && (
				<StaticSiteActions siteId={siteId} allowUpload={!!workspace.staticPackageUpload && target === undefined}
					originalReleaseId={workspace.originalSiteRestorable ? currentId : undefined}
					onChanged={(id) => {
						if (id) focusBuild(id);
						else reloadHistory();
					}} />
			)}
			{editable && workspace.buildable && deployable && target !== null && (
				<DeployThemeButton siteId={siteId} contentTarget={target} primary={deployTarget} onQueued={(build) => focusBuild(build.id)} />
			)}
			{editable && workspace.buildable && target !== null && (
				<Button type={deployTarget && deployable ? 'default' : 'primary'} loading={submission.busy} onClick={() => void submission.run(
					() => target ? createBuild(siteId, target) : createBuild(siteId),
					(build) => focusBuild(build.id)
				)}>{t('builds.create')}</Button>
			)}
		</div>
	);
	const header = usePageHeader({ content: filters, actions });

	const columns: TableProps<DeliveryRow>['columns'] = [
		{
			title: t('delivery.record'),
			width: 242,
			render: (_, row) => (
				<>
					{row.kind === 'build' || !row.nested
						? artifactLabel(row.record) : t('releases.title')}
					<div>
						<Popover trigger="click" placement="bottomLeft" content={() => recordDetails(row)}>
							<Button type="link" size="small" aria-label={t('delivery.recordDetails', { id: row.record.id })}>
								<code>{row.record.id.slice(0, 8)}</code>
							</Button>
						</Popover>
					</div>
				</>
			)
		},
		{
			title: t('builds.status'),
			width: 250,
			render: (_, row) => {
				if (row.kind === 'release') return (
					<>
						{releaseStatus(row.record, currentId)}
						{row.record.failure && <div><Typography.Text type="danger">{failureDetail(row.record.failure)}</Typography.Text></div>}
					</>
				);
				const build = row.record;
				const deployment = build.deploymentStatus;
				const latest = row.children.find(({ record }) => record.id === currentId)?.record ?? row.children[0]?.record;
				return (
					<>
						<div className="control-group">
							{buildStatus(build)}
							{deployment && (deploymentPending(build) || !latest) ? (
								<StatusTag kind={deployment === 'failed' ? 'danger' : deployment === 'interrupted' ? 'warning' : deploymentPending(build) ? 'info' : 'neutral'}>
									{t(`delivery.${deployment}`)}
								</StatusTag>
							) : latest && releaseStatus(latest, currentId)}
						</div>
						{build.failure && <BuildFailureDetail failure={build.failure} />}
					</>
				);
			}
		},
		{ title: t('admin.createdAt'), dataIndex: 'createdAt', width: 170, render: timeText },
		{
			title: t('admin.actions'),
			width: 300,
			render: (_, row) => {
				if (row.kind === 'release') {
					const release = row.record;
					return <div className="control-group">
						{editable && deployable && release.status === 'superseded' && release.id !== currentId &&
							(release.artifactState ?? 'available') === 'available' && (
								<Button size="small" disabled={releaseUnavailable || submission.busy}
									onClick={() => confirmRelease(row)}>{t('releases.rollback')}</Button>
							)}
						{release.id !== currentId && releaseDeletion.rowAction(release)}
					</div>;
				}
				const build = row.record;
				const canPublish = editable && deployable && target === undefined && build.status === 'succeeded' &&
					(build.artifactState ?? 'available') === 'available' && !deploymentPending(build) &&
					!row.children.some(({ record }) => record.status !== 'failed' && record.artifactState !== 'deleted');
				return <div className="control-group">
					{preview(build)}
					{canPublish && <Button size="small" disabled={releaseUnavailable || submission.busy}
						onClick={() => confirmRelease(row)}>{t('releases.publish')}</Button>}
					{buildDeletion.rowAction(build)}
				</div>;
			}
		}
	];
	return (
		<div className="page-stack page-stack--fill">
			{!header && <div className="table-panel-header">{filters}{actions}</div>}
			{buildDeletion.error}
			{releaseDeletion.error}
			{target === null && <Alert type="error" showIcon title={t('delivery.invalidTarget')} />}
			{!site.workspace && edge.error && <Alert type="warning" showIcon title={t('edge.loadFailed')}
				action={<RetryButton size="small" onClick={edge.reload} />} />}
			{error && <Alert type="error" showIcon title={t(error)} description={loaded && t('common.staleData')}
				action={<RetryButton onClick={reload} />} />}
			{submission.error && <Alert type="error" showIcon title={t(submission.error)}
				closable={{ onClose: submission.clearError }} />}
			{(!loaded || (focused && focusedRows.length === 0 && loading)) && !error
				? <PageLoading spec="page" label={t('common.loading')} />
				: loaded && <>
				{current && <Alert type="success" showIcon title={`${t('releases.current')} · ${artifactLabel(current.release)}`} />}
				{focused && focusedRows.length === 0 && !error ? (
					<Alert type="info" showIcon title={t(releaseId ? 'error.releaseNotFound' : taskId ? 'delivery.taskNotFound' : 'error.buildNotFound')} />
				) : <TablePanel className="fill-height">
					<DataTable<DeliveryRow> scrollLabel={t('delivery.activity')} scroll={{ x: 1000 }}
						rowKey="key" columns={columns} dataSource={visible} pagination={false}
						expandable={{ expandedRowKeys: expanded, onExpandedRowsChange: (keys) => setExpanded([...keys]) }}
						locale={{ emptyText: t('delivery.emptyActivity') }} rowSelection={rowSelection} />
				</TablePanel>}
			</>}
		</div>
	);
}
