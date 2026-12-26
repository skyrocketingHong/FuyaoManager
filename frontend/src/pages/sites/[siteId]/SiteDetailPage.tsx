import { artifactLabel } from '../../../lib/api/delivery';
/**
 * SiteDetailPage: the site overview — the real provisioning/visibility/edge
 * state, the current live release, and the entry points into content,
 * configuration, and builds. No invented metrics.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useSyncExternalStore } from 'react';
import { Alert, Switch, Typography } from 'antd';
import { useFeedback } from '../../../lib/ui/feedback';
import { SiteDetail } from '../../../lib/sites/site-detail';
import {
	canEditSite,
	getCurrentRelease,
	getSiteEdge,
	provisionSite,
	putSiteVisibility,
	reapplySiteEdge,
	type Release,
	type SiteEdgeState
} from '../../../lib/api/management';
import { apiErrorKey } from '../../../lib/i18n/errors';
import { currentAuthGeneration } from '../../../lib/api/client';
import { i18nSnapshot, subscribeI18n, t } from '../../../lib/i18n/index';
import { timeText } from '../../../lib/admin/presentation';
import { upsertSite } from '../../../lib/sites/site-list';
import { ActionButton, RetryButton } from 'manager-ui/buttons';
import { Panel } from 'manager-ui/cards';
import { PageLoading, StatusTag } from 'manager-ui/indicators';
import { useCurrentSite } from '../../../components/layout/SiteBoundary';

type ReleaseState =
	| { kind: 'loading' }
	| { kind: 'none' }
	| { kind: 'live'; release: Release; originUrl: string }
	| { kind: 'error' };

/** Edge facts are explicit per-site state: loading and error never carry
 * facts, so the UI cannot borrow the previous site's deployable answer. */
type EdgeFacts = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; state: SiteEdgeState };

export default function SiteDetailPage() {
	const { siteId } = useParams<{ siteId: string }>();
	const boundarySite = useCurrentSite();
	useSyncExternalStore(subscribeI18n, i18nSnapshot);
	const feedback = useFeedback();
	const visibilityNotice = useId();
	const [switching, setSwitching] = useState(false);
	const [retrying, setRetrying] = useState(false);
	const [edge, setEdge] = useState<EdgeFacts>({ kind: 'loading' });
	const [reapplying, setReapplying] = useState(false);
	const [release, setRelease] = useState<ReleaseState>({ kind: 'loading' });
	// A fresh instance per siteId keeps data and error state from surviving a
	// switch between sites.
	const detail = useMemo(() => new SiteDetail(), [siteId]);
	// The latest route param, readable from async handlers: a closure captured
	// before a site switch still holds the old siteId.
	const siteIdRef = useRef(siteId);
	siteIdRef.current = siteId;
	// Mount/site generation: bumped on every site switch and on unmount. A
	// response applies only while the generation still matches, so a stale
	// answer can never overwrite the current site's facts.
	const generation = useRef(0);

	useEffect(() => {
		generation.current++;
		void detail.load(siteId ?? '', async () => {});
		return () => {
			generation.current++;
		};
	}, [detail, siteId]);

	const state = useSyncExternalStore(detail.subscribe, detail.getSnapshot);
	const site = state.site ?? boundarySite;

	// Deployment gating: only an answer for the CURRENT site, explicitly
	// ready, with isolated===false opens the deployable surfaces — anything
	// else (loading, error, a mismatched site payload, an absent field) stays
	// conservative.
	const trustedEdge =
		edge.kind === 'ready' && edge.state.site?.siteId === siteId ? edge.state : null;
	const isolated = !trustedEdge || trustedEdge.isolated !== false;
	const edgeEnabled = trustedEdge !== null && trustedEdge.enabled === true;

	const refreshEdge = useCallback(async () => {
		if (!siteId) return;
		const myGen = generation.current;
		setEdge({ kind: 'loading' });
		try {
			const next = await getSiteEdge(siteId);
			if (siteIdRef.current !== siteId || myGen !== generation.current) return;
			setEdge(next.site?.siteId === siteId ? { kind: 'ready', state: next } : { kind: 'error' });
		} catch {
			if (siteIdRef.current !== siteId || myGen !== generation.current) return;
			setEdge({ kind: 'error' });
		}
	}, [siteId]);

	const refreshRelease = useCallback(async () => {
		if (!siteId) return;
		const myGen = generation.current;
		setRelease({ kind: 'loading' });
		try {
			const current = await getCurrentRelease(siteId);
			if (siteIdRef.current !== siteId || myGen !== generation.current) return;
			setRelease(
				current.release
					? { kind: 'live', release: current.release, originUrl: current.originUrl }
					: { kind: 'none' }
			);
		} catch (err) {
			if (siteIdRef.current !== siteId || myGen !== generation.current) return;
			if (apiErrorKey(err) === 'error.noLiveRelease') {
				setRelease({ kind: 'none' });
			} else {
				setRelease({ kind: 'error' });
			}
		}
	}, [siteId]);

	useEffect(() => {
		// A site switch starts from a clean slate: no facts from the previous
		// site survive into the loading state, and the in-flight action
		// spinners belonged to the previous site's rows. The site record is
		// not a trigger — the edge and release requests depend on the siteId
		// only.
		setEdge({ kind: 'loading' });
		setRelease({ kind: 'loading' });
		setSwitching(false);
		setReapplying(false);
		void refreshEdge();
		void refreshRelease();
	}, [refreshEdge, refreshRelease]);

	async function handleReapply() {
		if (!siteId) return;
		const myGen = generation.current;
		setReapplying(true);
		try {
			await reapplySiteEdge(siteId);
			if (generation.current !== myGen) return;
			feedback.success(t('edge.applied'));
		} catch (err) {
			if (generation.current !== myGen) return;
			const key = apiErrorKey(err);
			if (key !== null) feedback.warning(t(key));
		} finally {
			await refreshEdge();
			setReapplying(false);
		}
	}

	async function handleVisibility(publicOn: boolean) {
		if (!siteId || !site) return;
		const myGen = generation.current;
		const authGen = currentAuthGeneration();
		setSwitching(true);
		try {
			const updated = await putSiteVisibility(siteId, publicOn ? 'public' : 'private');
			if (generation.current !== myGen) return;
			upsertSite(updated, authGen);
			await detail.load(siteId, async () => {});
			await refreshEdge();
		} catch (err) {
			if (generation.current !== myGen) return;
			const key = apiErrorKey(err);
			if (key !== null) feedback.warning(t(key));
		} finally {
			setSwitching(false);
		}
	}

	async function handleRetryProvision() {
		if (!siteId || !site || !canEditSite(site) || retrying) return;
		const myGen = generation.current;
		const authGen = currentAuthGeneration();
		setRetrying(true);
		try {
			const refreshed = await provisionSite(siteId);
			if (generation.current !== myGen) return;
			upsertSite(refreshed, authGen);
			await detail.load(siteId, async () => {});
		} catch (err) {
			if (generation.current !== myGen) return;
			const key = apiErrorKey(err);
			if (key !== null) feedback.warning(t(key));
		} finally {
			setRetrying(false);
		}
	}

	if (!site) {
		return state.errorKey ? (
			<Alert
				type="error"
				showIcon
				title={t(state.errorKey as never)}
				action={<RetryButton onClick={() => void detail.load(siteId ?? '', async () => {})} />}
			/>
		) : (
			<PageLoading spec="page" label={t('common.loading')} />
		);
	}

	return (
		<div className="page-stack">
			<Panel flush={false} title={t('overview.stateTitle')}>
				<dl className="fact-grid">
					<div>
						<dt>{t('site.slug')}</dt>
						<dd className="version-text">{site.slug}</dd>
					</div>
					<div>
						<dt>{t('site.provisionState')}</dt>
						<dd>
							<span className="control-group">
								<StatusTag
									kind={
										site.provisionState === 'ready'
											? 'success'
											: site.provisionState === 'failed'
												? 'danger'
												: 'info'
									}
								>
									{t(`site.provision.${site.provisionState}` as never)}
								</StatusTag>
								{site.provisionState === 'failed' ? (
									<ActionButton
										size="small"
										loading={retrying}
										disabledReason={canEditSite(site) ? undefined : t('error.forbidden')}
										onClick={() => void handleRetryProvision()}
									>
										{t('sites.retryProvision')}
									</ActionButton>
								) : null}
							</span>
						</dd>
					</div>
					<div>
						<dt id={`${visibilityNotice}-label`}>{t('site.visibility')}</dt>
						<dd>
							<span className="control-group">
								<Switch
									aria-labelledby={`${visibilityNotice}-label`}
									aria-describedby={
										!canEditSite(site) ? `${visibilityNotice}-permission`
											: trustedEdge?.isolated || edge.kind === 'error' ? visibilityNotice : undefined
									}
									checked={site.visibility === 'public'}
									onChange={(checked) => void handleVisibility(checked)}
									loading={switching}
									disabled={!canEditSite(site) || isolated}
								/>
								<span>{t(site.visibility === 'public' ? 'site.visibility.public' : 'site.visibility.private')}</span>
							</span>
							{!canEditSite(site) && (
								<div id={`${visibilityNotice}-permission`} className="text-caption subtle">
									{t('error.forbidden')}
								</div>
							)}
							{trustedEdge?.isolated && (
								<div id={visibilityNotice} className="text-caption subtle">{t('edge.isolatedNotice')}</div>
							)}
						</dd>
					</div>
					<div>
						<dt>{t('site.role')}</dt>
						<dd>
							<StatusTag kind="neutral">{t(`role.${site.role}` as never)}</StatusTag>
						</dd>
					</div>
					<div>
						<dt>{t('site.updatedAt')}</dt>
						<dd>{timeText(site.updatedAt)}</dd>
					</div>
					<div>
						<dt>{t('site.createdAt')}</dt>
						<dd>{timeText(site.createdAt)}</dd>
					</div>
				</dl>
			</Panel>

			<Panel flush={false} title={t('edge.title')}>
				{edge.kind === 'error' ? (
					<Alert
						type="error"
						showIcon
						title={<span id={visibilityNotice}>{t('edge.loadFailed')}</span>}
						action={<RetryButton size="small" onClick={() => void refreshEdge()} />}
					/>
				) : !trustedEdge ? (
					// Loading, or a payload that does not belong to this site: no
					// facts are on display.
					<PageLoading spec="section" />
				) : trustedEdge.isolated ? (
					trustedEdge.site?.port ? (
						<div className="control-group">
							{/* A reserved origin stays plain text while deployment is isolated. */}
							<Typography.Text className="version-text">
								{trustedEdge.site.originUrl}
							</Typography.Text>
							<StatusTag kind={trustedEdge.site.currentOk ? 'success' : 'neutral'}>
								{trustedEdge.site.currentOk ? t('edge.pointerMatch') : t('edge.pointerMismatch')}
							</StatusTag>
						</div>
					) : (
						<Typography.Text type="secondary">{t('edge.pendingEntry')}</Typography.Text>
					)
				) : trustedEdge.site?.port ? (
					<div className="control-group">
						<a
							href={trustedEdge.site.originUrl}
							target="_blank"
							rel="noreferrer"
							className="version-text"
						>
							{trustedEdge.site.originUrl}
						</a>
						<StatusTag kind={trustedEdge.inSync ? 'success' : 'warning'}>
							{trustedEdge.inSync ? t('edge.inSync') : t('edge.drifted')}
						</StatusTag>
						<StatusTag kind={trustedEdge.site.currentOk ? 'success' : 'neutral'}>
							{trustedEdge.site.currentOk ? t('edge.pointerMatch') : t('edge.pointerMismatch')}
						</StatusTag>
						{!edgeEnabled ? (
							<Typography.Text type="secondary">{t('edge.unconfigured')}</Typography.Text>
						) : null}
						{canEditSite(site) ? (
							<ActionButton
								size="small"
								loading={reapplying}
								disabledReason={edgeEnabled ? undefined : t('edge.unconfigured')}
								onClick={() => void handleReapply()}
							>
								{t('edge.reapply')}
							</ActionButton>
						) : null}
						{trustedEdge.lastError ? (
							<Typography.Text type="danger" className="text-caption">
								{trustedEdge.lastError}
							</Typography.Text>
						) : null}
					</div>
				) : (
					<Typography.Text type="secondary">{t('edge.pendingEntry')}</Typography.Text>
				)}
			</Panel>

			<Panel flush={false} title={t('overview.currentRelease')}>
				{release.kind === 'loading' ? (
					<PageLoading spec="section" />
				) : release.kind === 'none' ? (
					<Typography.Text type="secondary">{t('overview.noRelease')}</Typography.Text>
				) : release.kind === 'error' ? (
					<Alert
						type="error"
						showIcon
						title={t('error.generic')}
						action={<RetryButton onClick={() => void refreshRelease()} />}
					/>
				) : (
					<div className="control-group">
						<StatusTag kind="success">{t('overview.live')}</StatusTag>
						<span className="version-text">
							<Link to={`/sites/${siteId}/releases?releaseId=${encodeURIComponent(release.release.id)}`}>
								{artifactLabel(release.release)}
							</Link>
						</span>
						{isolated ? (
							<Typography.Text className="version-text">{release.originUrl}</Typography.Text>
						) : (
							<a href={release.originUrl} target="_blank" rel="noreferrer" className="version-text">
								{release.originUrl}
							</a>
						)}
					</div>
				)}
			</Panel>
		</div>
	);
}
