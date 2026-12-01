import { artifactLabel } from '../../../lib/api/delivery';
import { useCallback } from 'react';
import { Alert, Typography } from 'antd';
import { Link, useParams } from 'react-router-dom';
import { useCurrentSite } from '../../../components/layout/SiteBoundary';
import { Panel } from '../../../components/Panel';
import PageLoading from '../../../components/PageLoading';
import { useAdminQuery } from '../../../lib/admin/requests';
import { getSiteOverview, type SiteOverview } from '../../../lib/api/content';
import { allowSitePage, siteWorkspace } from '../../../lib/navigation/workspace';
import { t } from '../../../lib/i18n/index';
import SiteDetailPage from './SiteDetailPage';
import ContentStatistics from '../../../components/ContentStatistics';
import NumericReadout from '../../../components/NumericReadout';
import CaddySitePage from './caddy/CaddySitePage';
import StatusTag from '../../../components/StatusTag';
import { getCurrentRelease } from '../../../lib/api/management';
import { ApiError } from '../../../lib/api/client';
import { RefreshButton, RetryButton } from '../../../components/ActionButton';

type Analytics = SiteOverview['analytics'];
function TrafficStatistics({
	analytics,
	loading,
	reload
}: {
	analytics: Analytics;
	loading: boolean;
	reload: () => void;
}) {
	if (analytics.configured !== true) return null;
	const latest = analytics.available === true ? analytics.latest : null;
	return (
		<Panel
			title={t('overview.traffic')}
			tags={
				latest && (
					<span className="tag-group">
						<span>{latest.date}</span>
						{analytics.cache === 'stale' && (
							<StatusTag kind="neutral">{t('overview.cachedSnapshot')}</StatusTag>
						)}
					</span>
				)
			}
			actions={latest ? <RefreshButton loading={loading} onClick={reload} /> : undefined}
		>
			{latest ? (
				<dl className="fact-grid">
					<NumericReadout label={t('overview.pageViews')} value={latest.pageViews} />
					<NumericReadout label={t('overview.requests')} value={latest.requests} />
					<NumericReadout label={t('overview.uniques')} value={latest.uniques} />
				</dl>
			) : (
				<Alert
					type="info"
					showIcon
					title={t('overview.trafficUnavailable')}
					action={<RetryButton loading={loading} onClick={reload} />}
				/>
			)}
		</Panel>
	);
}

function CaddyCurrentRelease({ siteId }: { siteId: string }) {
	const load = useCallback(async () => {
		try {
			const current = await getCurrentRelease(siteId);
			if (
				!current.release ||
				current.release.siteId !== siteId ||
				current.release.status !== 'live'
			)
				throw new Error('Unexpected current release');
			return current;
		} catch (error) {
			if (error instanceof ApiError && error.status === 404 && error.code === 'no_live_release')
				return null;
			throw error;
		}
	}, [siteId]);
	const query = useAdminQuery(load, { retainOnError: true });
	const current = query.data;
	let safeOrigin = false;
	if (current?.originUrl) {
		try {
			safeOrigin = ['http:', 'https:'].includes(new URL(current.originUrl).protocol);
		} catch {
			/* Render an invalid origin as text. */
		}
	}
	return (
		<Panel title={t('overview.currentRelease')}>
			<div className="page-stack">
				{query.error && (
					<Alert
						type={current ? 'warning' : 'error'}
						showIcon
						title={t(query.error)}
						description={current ? t('common.staleData') : undefined}
						action={<RetryButton onClick={query.reload} />}
					/>
				)}
				{query.loading && !current ? (
					<PageLoading spec="section" />
				) : current ? (
					<div className="control-group">
						<StatusTag kind="success">{t('overview.platformPublished')}</StatusTag>
						<code>
							{artifactLabel(current.release)}
						</code>
						{current.originUrl &&
							(safeOrigin ? (
								<a href={current.originUrl} target="_blank" rel="noreferrer" className="version-text">
									{current.originUrl}
								</a>
							) : (
								<Typography.Text className="version-text">{current.originUrl}</Typography.Text>
							))}
					</div>
				) : !query.error ? (
					<Typography.Text>{t('overview.caddyNotPublished')}</Typography.Text>
				) : null}
				<Link to={`/sites/${siteId}/caddy`}>{t('nav.caddy')}</Link>
			</div>
		</Panel>
	);
}

export default function SiteOverviewPage() {
	const { siteId = '' } = useParams();
	const site = useCurrentSite();
	const workspace = site ? siteWorkspace(site) : null;
	const hasCaddy = site?.workspace?.hasCaddy === true;
	const hasContent = !!workspace && (workspace.themeEnabled || workspace.themeSelectable);
	const load = useCallback(
		(signal: AbortSignal) => (hasContent ? getSiteOverview(siteId, signal) : Promise.resolve(null)),
		[siteId, hasContent]
	);
	const query = useAdminQuery(load, { retainOnError: true });
	const overview = query.data;
	if (site?.kind === 'public_page') {
		return (
			<Panel title={site.name}>
				{site.description && <Typography.Paragraph>{site.description}</Typography.Paragraph>}
				<div className="control-group">
					{allowSitePage(site, 'site.public-page') && (
						<Link to={`/sites/${siteId}/public-page`}>{t('nav.publicPage')}</Link>
					)}
					{hasCaddy && <Link to={`/sites/${siteId}/caddy`}>{t('nav.caddy')}</Link>}
				</div>
			</Panel>
		);
	}
	if (!hasContent) return <CaddySitePage />;
	return (
		<div className="page-stack">
			{query.error && (
				<Alert
					type={overview ? 'warning' : 'error'}
					title={t(query.error)}
					description={overview ? t('common.staleData') : undefined}
					showIcon
					action={<RetryButton onClick={query.reload} />}
				/>
			)}
			{(overview || query.loading) && <div className="workspace-grid">
				<Panel title={t('overview.content')} className={overview ? 'workspace-main' : undefined}
					loading={!overview && query.loading}>
					{overview && <ContentStatistics counts={overview.counts} />}
				</Panel>
				{overview && (
					<Panel title={t('overview.themePanel')} className="workspace-side">
						<div className="control-group">
							{overview.theme.selected && overview.theme.theme ? (
								<code>
									{overview.theme.theme.themeId} @ {overview.theme.theme.version}
								</code>
							) : (
								t('themes.unselected')
							)}
							{allowSitePage(site, 'site.theme') && (
								<Link to={`/sites/${siteId}/theme`}>{t('nav.themeSelection')}</Link>
							)}
							{allowSitePage(site, 'site.sources') && (
								<Link to={`/sites/${siteId}/content-sources`}>{t('nav.contentSources')}</Link>
							)}
							{allowSitePage(site, 'site.builds') && (
								<Link to={`/sites/${siteId}/builds`}>{t('nav.builds')}</Link>
							)}
							{allowSitePage(site, 'site.releases') && (
								<Link to={`/sites/${siteId}/releases`}>{t('nav.releases')}</Link>
							)}
						</div>
					</Panel>
				)}
			</div>}
			{overview && (
				<TrafficStatistics
					analytics={overview.analytics}
					loading={query.loading}
					reload={query.reload}
				/>
			)}
			{hasCaddy ? <CaddyCurrentRelease key={siteId} siteId={siteId} /> : <SiteDetailPage />}
		</div>
	);
}
