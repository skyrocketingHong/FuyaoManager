import StaticSiteActions from '../delivery/StaticSiteActions';
import DeployThemeButton from '../delivery/DeployThemeButton';
import { artifactLabel } from '../../../../lib/api/delivery';
import { parseContentTarget } from '../../../../lib/api/content-workflow';
import { useArtifactFilter } from '../delivery/useArtifactFilter';
import { ArtifactStatus, useArtifactDeletion } from '../delivery/useArtifactDeletion';
import { queryValue, usePageQuery } from '../../../../lib/navigation/query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Alert, Button, Select, Space, Typography } from 'antd';
import { useFeedback } from '../../../../lib/ui/feedback';
import { useConfirmDialog } from '../../../../lib/ui/confirmation';
import DataTable from '../../../../components/DataTable';
import ActionButton, { RetryButton } from '../../../../components/ActionButton';
import Trans from '../../../../components/i18n/Trans';
import { usePageHeader } from '../../../../components/PageHeader';
import PageLoading from '../../../../components/PageLoading';
import StatusTag from '../../../../components/StatusTag';
import VersionText from '../../../../components/VersionText';
import { TablePanel } from '../../../../components/Panel';
import {
	canEditSite,
	createRelease,
	getCurrentRelease,
	getSite,
	getSiteEdge,
	listBuilds,
	listReleases,
	rollbackRelease,
	type BuildTask,
	type Release,
	type ReleaseCreate,
	type Site,
	type SiteEdgeState
} from '../../../../lib/api/management';
import { ApiError, isTemporaryReadFailure } from '../../../../lib/api/client';
import { apiErrorKey } from '../../../../lib/i18n/errors';
import { t, type MessageKey } from '../../../../lib/i18n/index';
import { hasSiteWorkspace } from '../../../../lib/navigation/workspace';

interface CurrentView {
	release: Release;
	originUrl: string;
}

/** Edge facts are explicit per-site state: loading and error never carry
 * facts, so the UI cannot borrow the previous site's deployable answer. */
type EdgeFacts = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; state: SiteEdgeState };

/** A publish 422 answering application/json carries a failed release record. */
function failedReleaseOf(err: unknown): Release | null {
	if (err instanceof ApiError && err.body && typeof err.body === 'object') {
		const body = err.body as Partial<Release>;
		if (body.status === 'failed' && body.failure) return body as Release;
	}
	return null;
}

/** Readable names for the documented publish stages; unknown stages stay raw. */
const releaseStageKeys: Record<string, MessageKey> = {
	'capability-check': 'releases.failureStage.capability-check',
	artifacts: 'releases.failureStage.artifacts',
	workspace: 'releases.failureStage.workspace',
	'release-metadata': 'releases.failureStage.release-metadata',
	persist: 'releases.failureStage.persist'
};

function releaseStageLabel(stage: string): string {
	const key = releaseStageKeys[stage];
	return key ? t(key) : stage;
}

function releaseFailureDetail(failure: NonNullable<Release['failure']>): string {
	const missing = [
		failure.missingArtifacts?.length
			? `${t('releases.failureMissing.artifacts')}: ${failure.missingArtifacts.join(', ')}`
			: '',
		failure.missingCapabilities?.length
			? `${t('releases.failureMissing.capabilities')}: ${failure.missingCapabilities.join(', ')}`
			: '',
		failure.missingUrlConventions?.length
			? `${t('releases.failureMissing.urlConventions')}: ${failure.missingUrlConventions.join(', ')}`
			: ''
	].filter(Boolean);
	return [releaseStageLabel(failure.stage), ...missing].join(', ');
}

function deploymentPending(build: BuildTask) {
	return build.deploymentStatus === 'waiting' || build.deploymentStatus === 'publishing';
}

export default function ReleasesPage() {
	const { siteId } = useParams<{ siteId: string }>();
	const navigate = useNavigate();
	const [site, setSite] = useState<Site | null>(null);
	const [current, setCurrent] = useState<CurrentView | null>();
	const [releases, setReleases] = useState<Release[] | null>(null);
	const [succeeded, setSucceeded] = useState<BuildTask[]>([]);
	const [params, setParams] = usePageQuery();
	const candidate = queryValue(params, 'build');
	const target = parseContentTarget(params);
	const focus = params.get('releaseId');
	const taskId = params.get('task');
	const [jobs, setJobs] = useState<BuildTask[]>([]);
	const [errorKey, setErrorKey] = useState<MessageKey | null>(null);
	const [publishing, setPublishing] = useState(false);
	const [rollingBack, setRollingBack] = useState(false);
	const feedback = useFeedback();
	const confirmDialog = useConfirmDialog(siteId);
	const [edge, setEdge] = useState<EdgeFacts>({ kind: 'loading' });
	// The latest route param, readable from async handlers: a closure captured
	// before a site switch still holds the old siteId.
	const siteIdRef = useRef(siteId);
	// Mount/site generation: bumped on every site switch and on unmount.
	const generation = useRef(0);
	// Request epoch: late responses for a previous site (or after unmount)
	// can never overwrite the current state.
	const epoch = useRef(0);

	const refreshEdge = useCallback(async () => {
		if (!siteId) return;
		const myGen = generation.current;
		setEdge({ kind: 'loading' });
		try {
			const next = await getSiteEdge(siteId);
			if (siteIdRef.current !== siteId || myGen !== generation.current) return;
			setEdge({ kind: 'ready', state: next });
		} catch {
			if (siteIdRef.current !== siteId || myGen !== generation.current) return;
			setEdge({ kind: 'error' });
		}
	}, [siteId]);

	const refresh = useCallback(async () => {
		if (!siteId) return;
		// A refresh captures the generation at its start: a success path
		// invoked by an old handler must not bump the epoch with the previous
		// site's request and overwrite the current site's list.
		const myGen = generation.current;
		const my = ++epoch.current;
		try {
			const [releaseList, buildList] = await Promise.all([listReleases(siteId), listBuilds(siteId)]);
			if (my !== epoch.current || myGen !== generation.current) return;
			const activeRelease = await getCurrentRelease(siteId).catch((err: unknown) => {
				if (err instanceof ApiError && err.code === 'no_live_release') return null;
				throw err;
			});
			if (my !== epoch.current || myGen !== generation.current) return;
			setReleases(releaseList);
			setJobs(buildList.filter((build) => !!build.deploymentStatus));
			setSucceeded(
				buildList.filter(
					(b) => b.status === 'succeeded' && !deploymentPending(b) && (b.artifactState ?? 'available') === 'available'
				)
			);
			setCurrent(activeRelease);
			setErrorKey(null);
		} catch (err) {
			if (my !== epoch.current || myGen !== generation.current) return;
			if (!isTemporaryReadFailure(err)) {
				setReleases(null);
				setSucceeded([]);
				setCurrent(undefined);
			}
			const key = apiErrorKey(err);
			if (key === 'error.unauthenticated') {
				navigate('/login');
				return;
			}
			setErrorKey(key ?? 'error.generic');
		}
	}, [siteId, navigate]);

	// Site change (same component instance, different route param): reset all
	// state — including the candidate and the rollback dialog — before
	// loading, so nothing from the previous site survives.
	useEffect(() => {
		if (!siteId) return;
		epoch.current++;
		generation.current++;
		setSite(null);
		setCurrent(undefined);
		setReleases(null);
		setJobs([]);
		setSucceeded([]);
		setErrorKey(null);
		setEdge({ kind: 'loading' });
		// In-flight action spinners belong to the previous site's rows.
		setPublishing(false);
		setRollingBack(false);
		siteIdRef.current = siteId;
		void refreshEdge();
		return () => {
			epoch.current++;
			generation.current++;
		};
	}, [siteId, refresh, refreshEdge, navigate]);

	const activeReleaseId = current?.release.id;
	useEffect(() => {
		if (!siteId) return;
		let cancelled = false;
		getSite(siteId)
			.then((s) => {
				if (!cancelled) setSite(s);
			})
			.catch((err) => {
				if (cancelled) return;
				if (apiErrorKey(err) === 'error.unauthenticated') {
					navigate('/login');
				}
			});
		return () => {
			cancelled = true;
		};
	}, [siteId, activeReleaseId, navigate]);

	useEffect(() => {
		if (!jobs.some(deploymentPending)) return;
		const timer = window.setInterval(() => void refresh(), 3000);
		return () => window.clearInterval(timer);
	}, [jobs, refresh]);

	useEffect(() => {
		void refresh();
	}, [refresh, taskId]);

	async function handlePublish() {
		// Act on the effective candidate: the user's explicit selection when
		// made, otherwise the newest unreleased succeeded build shown in the
		// selector. The action is always bound to a concrete build id.
		if (!siteId || target !== undefined || !effectiveCandidate || isolated || publishing) return;
		const myGen = generation.current;
		setPublishing(true);
		try {
			const body: ReleaseCreate = { buildId: effectiveCandidate, reasons: ['manual'] };
			await createRelease(siteId, body);
			if (generation.current !== myGen) return;
			await refresh();
		} catch (err) {
			if (generation.current !== myGen) return;
			// A persisted failure record answers application/json with the
			// failed release; surface its structured detail and refresh the
			// history so the attempt is visible.
			const failed = failedReleaseOf(err);
			if (failed && failed.failure) {
				feedback.error(
					t('releases.publishFailed', { detail: releaseFailureDetail(failed.failure) })
				);
			} else {
				const key = apiErrorKey(err);
				if (key === 'error.unauthenticated') {
					navigate('/login');
					setPublishing(false);
					return;
				}
				// Unknown errors still get an explicit fallback message.
				feedback.error(key !== null ? t(key) : t('error.generic'));
			}
			await refresh();
		} finally {
			if (generation.current === myGen) setPublishing(false);
		}
	}

	async function handleRollback(target: Release) {
		if (!siteId || rollingBack || isolated) return;
		const myGen = generation.current;
		setRollingBack(true);
		try {
			await rollbackRelease(siteId, target.id);
			if (generation.current !== myGen) return;
			await refresh();
		} catch (err) {
			if (generation.current !== myGen) return;
			feedback.error(t(apiErrorKey(err) ?? 'error.generic'));
		} finally {
			if (generation.current === myGen) setRollingBack(false);
		}
	}

	function confirmRollback(target: Release) {
		void confirmDialog({
			title: t('releases.rollback'),
			okText: t('releases.rollback'),
			cancelText: t('common.cancel'),
			okButtonProps: { danger: true },
			content: (
				<div className="version-facts">
					<VersionText>{artifactLabel(target)}</VersionText>
					<VersionText>{target.id}</VersionText>
					<span>{t('releases.rollbackConfirm')}</span>
				</div>
			),
			onOk: () => handleRollback(target)
		});
	}

	const editable = site !== null && canEditSite(site);
	const workspace = site && hasSiteWorkspace(site) ? site.workspace : null;
	// Deployment facts: nothing known (loading, fetch failure) counts as
	// deployable — the isolation presentation is the conservative default.
	// Deployment gating: only an answer for the CURRENT site, explicitly
	// ready, with isolated===false opens the deployable surfaces — anything
	// else (loading, error, a mismatched site payload, an absent field) stays
	// conservative.
	const trusted = workspace
		? workspace.deployable
		: edge.kind === 'ready' && edge.state.site?.siteId === siteId && edge.state.isolated === false;
	const isolated = !trusted;
	// Only releases that actually back content block a build from being
	// published again; failed attempts do not.
	const releasedBuildIds = new Set(
		(releases ?? [])
			.filter((r) => r.status !== 'failed' && r.artifactState !== 'deleted')
			.map((r) => r.buildId)
	);
	const candidateOptions = succeeded.map((build) => ({
		value: build.id,
		label: releasedBuildIds.has(build.id)
			? `${build.id.slice(0, 8)} · ${t('releases.candidatePublished')}`
			: build.id.slice(0, 8)
	}));
	// Default the candidate to the newest succeeded build that has not been
	// released yet, without silently publishing anything.
	const effectiveCandidate = params.has('build')
		? (succeeded.find((b) => b.id === candidate)?.id ?? null)
		: (succeeded.find((b) => !releasedBuildIds.has(b.id))?.id ?? null);
	// Why the publish button is off: one reason at a time, surfaced on the
	// button itself so viewers and empty-catalog states are explained without
	// a permanent alert wall above the table. Isolation stays alert-only: the
	// page-level notice already states it, and a repeated tooltip would just
	// duplicate the same sentence for screen readers.
	const publishDisabledReason = !editable
		? t('releases.roleNotice')
		: isolated
			? undefined
			: effectiveCandidate === null
				? t('releases.noSucceededBuild')
				: releasedBuildIds.has(effectiveCandidate)
					? t('releases.candidatePublished')
					: undefined;

	const headerContent = editable && succeeded.length > 0 && (
		<Select
			id="release-candidate"
			style={{ minWidth: 220, maxWidth: '100%' }}
			value={effectiveCandidate}
			placeholder={t('releases.candidate')}
			onChange={(build) => setParams({ build })}
			options={candidateOptions}
			aria-label={t('releases.candidate')}
		/>
	);
	const { visible, tabs } = useArtifactFilter(
		(releases ?? []).filter((row) => !focus || row.id === focus),
		'nav.releases',
		(row) => row.status === 'live' || row.status === 'superseded'
	);
	const deletion = useArtifactDeletion(
		siteId,
		site?.role === 'owner',
		'releases',
		visible,
		refresh
	);
	const headerActions = (
		<div className="control-group">
			{deletion.actions}
			{siteId && workspace && (workspace.staticPackageUpload || workspace.originalSiteRestorable) && (
				<StaticSiteActions
					key={siteId}
					siteId={siteId}
					allowUpload={!!workspace.staticPackageUpload && target === undefined}
					originalReleaseId={workspace.originalSiteRestorable ? current?.release.id : undefined}
					onChanged={(id) => {
						if (id) setParams({ build: id, task: null, releaseId: null, filter: null });
						void refresh();
					}}
				/>
			)}
			{siteId && workspace?.buildable && trusted && (
				<DeployThemeButton key={siteId} siteId={siteId} contentTarget={target} />
			)}
			{!isolated && current && current.originUrl ? (
				<Button href={current.originUrl} target="_blank">
					<Trans text={t('releases.open')} />
				</Button>
			) : null}
			<ActionButton
				type="primary"
				loading={publishing}
				disabledReason={publishDisabledReason}
				disabled={isolated || target !== undefined}
				onClick={() => void handlePublish()}
			>
				<Trans text={t('releases.publish')} />
			</ActionButton>
		</div>
	);
	const headerActive = usePageHeader({
		content: (
			<div className="control-group">
				{tabs}
				{headerContent}
			</div>
		),
		actions: headerActions
	});

	return (
		<div className="page-stack page-stack--fill">
			{deletion.error}
			{target === null && <Alert type="error" title={t('delivery.invalidTarget')} />}
			{jobs.filter((job) => taskId ? job.id === taskId : deploymentPending(job)).map((job) => {
				const status = job.deploymentStatus;
				if (!status) return null;
				const failed = status === 'failed' || status === 'interrupted';
				return (
					<Alert
						key={job.id}
						type={failed ? 'error' : status === 'live' ? 'success' : 'info'}
						title={`${t('delivery.task')} · ${artifactLabel(job)} · ${t(`delivery.${status}`)}`}
						action={
							<Link to={`/sites/${siteId}/builds?buildId=${job.id}`}>{t('delivery.openBuild')}</Link>
						}
					/>
				);
			})}
			{candidate && succeeded.some((build) => build.id === candidate && build.artifactKind === 'static_package') && (
				<Link to={`/sites/${siteId}/builds?buildId=${candidate}`}>{t('builds.preview')}</Link>
			)}
			{!headerActive ? (
				<div className="panel-actions">{headerActions}</div>
			) : null}
			{errorKey !== null ? (
				<Alert
					type="error"
					showIcon
					title={t(errorKey)}
					description={releases && t('common.staleData')}
					action={<RetryButton onClick={() => void refresh()} />}
				/>
			) : null}
			{releases === null ? (
				errorKey === null && <PageLoading spec="page" label={t('common.loading')} />
			) : (
				<>
					{current ? (
						<Alert
							type="success"
							showIcon
							title={`${t('releases.current')}: ${artifactLabel(current.release)}`}
						/>
					) : current === null ? (
						<Alert type="info" showIcon title={t('releases.noLive')} />
					) : null}
					{workspace ? (
						!workspace.deployable && (
							<Alert type="info" showIcon title={t('error.deploymentDisabled')} />
						)
					) : edge.kind === 'loading' ? (
						<Typography.Text type="secondary">{t('common.loading')}</Typography.Text>
					) : edge.kind === 'error' ? (
						<Alert
							type="warning"
							showIcon
							title={t('edge.loadFailed')}
							action={<RetryButton size="small" onClick={() => void refreshEdge()} />}
						/>
					) : edge.state.isolated ? (
						<Alert type="info" showIcon title={t('edge.isolatedNotice')} />
					) : null}
					{!headerActive && editable && succeeded.length > 0 ? (
						<Space orientation="vertical">
							<label htmlFor="release-candidate">{t('releases.candidate')}</label>
							{headerContent}
						</Space>
					) : null}
					<TablePanel
						className="fill-height"
						title={t('releases.title')}
						actions={!headerActive ? tabs : undefined}
					>
						<DataTable<Release>
							scrollLabel={t('nav.releases')}
							className="releases-table"
							rowKey="id"
							dataSource={visible}
							rowSelection={deletion.rowSelection}
							pagination={false}
							columns={[
								{
									title: t('releases.buildColumn'),
									dataIndex: 'buildId',
									render: (_, record) => (
										<Typography.Text className="version-text" title={record.buildId}>
											{record.buildId.slice(0, 8)}
										</Typography.Text>
									)
								},
								{
									title: t('releases.themeColumn'),
									dataIndex: ['theme', 'themeId'],
									render: (_, record) => artifactLabel(record)
								},
								{
									title: t('releases.statusColumn'),
									dataIndex: 'status',
									render: (status: string, record) =>
										record.artifactState && record.artifactState !== 'available' ? (
											<ArtifactStatus state={record.artifactState} />
										) : (
											<StatusTag
												kind={
													status === 'live' ? 'success' : status === 'failed' ? 'danger' : 'neutral'
												}
											>
												{t(`releases.status.${status}` as never)}
											</StatusTag>
										)
								},
								{
									title: t('releases.reasons'),
									dataIndex: 'reasons',
									render: (_, record) => record.reasons.join(', ')
								},
								{
									title: t('admin.actions'),
									render: (_, record) => (
										<div className="control-group">
											{deletion.rowAction(record)}
											{record.failure ? (
												<Typography.Text type="danger">
													{releaseStageLabel(record.failure.stage)}
												</Typography.Text>
											) : null}
											{editable &&
											record.status === 'superseded' &&
											(record.artifactState ?? 'available') === 'available' ? (
												<Button
													size="small"
													disabled={isolated || rollingBack}
													onClick={() => confirmRollback(record)}
												>
													{t('releases.rollback')}
												</Button>
											) : null}
										</div>
									)
								}
							]}
						/>
					</TablePanel>
				</>
			)}
		</div>
	);
}
