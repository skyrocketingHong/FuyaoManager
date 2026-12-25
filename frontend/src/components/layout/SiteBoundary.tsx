/**
 * SiteBoundary: the site-context gate for every `/sites/:siteId/*` page. The
 * URL siteId is the authoritative site identity — the boundary loads exactly
 * that site and renders distinct states for loading, not-found/no-permission
 * (the API answers 404 for both), and transient load failure (with retry).
 * It never bounces back to the list and never substitutes another site.
 */
import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Alert, Button, Result, Spin } from 'antd';
import { useAdminQuery } from '../../lib/admin/requests';
import { currentAuthGeneration } from '../../lib/api/client';
import { getSite, type Site } from '../../lib/api/management';
import { t } from '../../lib/i18n/index';
import { RetryButton } from 'manager-ui/buttons';

const SiteContext = createContext<{ site: Site; reload: () => void } | null>(null);

/** The loaded site of the current `/sites/:siteId/*` scope (null outside). */
export function useCurrentSite(): Site | null {
	return useContext(SiteContext)?.site ?? null;
}

export function useRefreshCurrentSite(): (() => void) | undefined {
	return useContext(SiteContext)?.reload;
}

export default function SiteBoundary({ children }: { children: ReactNode }) {
	const { siteId = '' } = useParams<{ siteId: string }>();
	const load = useCallback((signal: AbortSignal) => getSite(siteId, signal), [siteId]);
	const { data: site, error, loading, reload } = useAdminQuery(load, { retainOnError: true });
	const context = useMemo(() => (site ? { site, reload } : null), [site, reload]);

	if (!site && loading) {
		return (
			<div className="boundary-loading" role="status">
				<Spin size="large" />
			</div>
		);
	}

	if (!site) {
		const unavailable = error === 'error.notFound' || error === 'error.forbidden';
		return (
			<Result
				status={unavailable ? '404' : 'warning'}
				title={t(unavailable ? 'site.boundary.notFoundTitle' : 'site.boundary.loadTitle')}
				subTitle={t(unavailable ? 'site.boundary.notFoundBody' : 'site.boundary.loadBody')}
				extra={
					<>
						{!unavailable ? (
							<RetryButton type="primary" onClick={reload} />
						) : null}
						<Link to="/sites">
							<Button>{t('site.boundary.backToSites')}</Button>
						</Link>
					</>
				}
			/>
		);
	}

	return (
		<SiteContext.Provider value={context} key={`${currentAuthGeneration()}:${siteId}:${site.role}`}>
			{error && (
				<Alert type="warning" showIcon title={t(error)}
					description={t('common.staleData')} action={<RetryButton onClick={reload} />} />
			)}
			{children}
		</SiteContext.Provider>
	);
}
