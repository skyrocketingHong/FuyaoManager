import { createContext, useCallback, useContext, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Alert } from 'antd';
import { useAdminQuery } from '../lib/admin/requests';
import { currentAuthGeneration } from '../lib/api/client';
import {
	getContentSources,
	getPlatformAMap,
	getPlatformContent,
	platformContent,
	type ContentResource,
	type ContentTarget
} from '../lib/api/content';
import type { Site } from '../lib/api/management';
import { t } from '../lib/i18n/index';
import IntegrationLink from './IntegrationLink';
import { RetryButton } from 'manager-ui/buttons';
import { PageLoading } from 'manager-ui/indicators';

interface ContentScope {
	target: ContentTarget | undefined;
	key: string;
	canEdit?: boolean;
	browserMapKey?: string;
}
const Context = createContext<ContentScope | null>(null);

export function ContentScopeProvider({
	site,
	resource,
	children
}: {
	site?: Site;
	resource: ContentResource;
	children: ReactNode;
}) {
	const load = useCallback(
		async (signal: AbortSignal) => {
			if (!site) return { metadata: await getPlatformContent(signal), shared: false };
			const { data } = await getContentSources(site.siteId, signal);
			return { shared: data.sources[resource] === 'platform', metadata: undefined };
		},
		[site?.siteId, site?.role, resource]
	);
	const query = useAdminQuery(load, { retainOnError: true });
	const shared = query.data?.shared === true;
	const target = site?.siteId ?? platformContent;
	const canEdit =
		!!query.data &&
		(site ? site.role !== 'viewer' && !shared : query.data.metadata?.canEdit === true);
	const key = `${currentAuthGeneration()}:${site?.siteId ?? 'platform'}:${resource}:${site?.role ?? ''}:${shared}:${canEdit}`;
	return (
		<Context.Provider key={key} value={{ target, key, canEdit, browserMapKey: query.data?.metadata?.amap?.browserKey }}>
			<div className="page-stack">
				{query.error && (
					<Alert
						type="error"
						showIcon
						title={t(query.error)}
						description={query.data && t('common.staleData')}
						action={<RetryButton onClick={query.reload} />}
					/>
				)}
				{shared && site && (
					<Alert
						type="info"
						showIcon
						title={t('content.shared')}
						action={<Link to={`/content/${resource}?fromSite=${encodeURIComponent(site.siteId)}`}>{t('content.openPlatform')}</Link>}
					/>
				)}
				{!query.data && query.loading && <PageLoading />}
				{query.data && children}
			</div>
		</Context.Provider>
	);
}

export function useContentScope(): ContentScope {
	const context = useContext(Context);
	const { siteId } = useParams<{ siteId: string }>();
	return context ?? { target: siteId, key: siteId ?? 'unresolved' };
}

/** Console maps use the platform key paired with the console's AMap proxy in every content scope. */
export function ContentMapKey({ children }: { children: (key: string) => ReactNode }) {
	const key = useContentScope().browserMapKey;
	if (key !== undefined) return children(key);
	return <RequestedMapKey>{children}</RequestedMapKey>;
}

function RequestedMapKey({ children }: { children: (key: string) => ReactNode }) {
	const query = useAdminQuery(getPlatformAMap);
	if (query.error) {
		return <Alert type="warning" showIcon title={t('footprints.mapUnavailable')}
			description={t(query.error)} action={<div className="control-group"><RetryButton onClick={query.reload} /><IntegrationLink service="map" /></div>} />;
	}
	if (!query.data) return <PageLoading spec="section" />;
	return children(query.data.data.browserKey);
}
