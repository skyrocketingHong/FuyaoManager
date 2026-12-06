import { useState } from 'react';
import { useCurrentSite } from '../../../../components/layout/SiteBoundary';
import { PageTabs, usePageHeader } from '../../../../components/PageHeader';
import { parseContentTarget } from '../../../../lib/api/content-workflow';
import { t, type MessageKey } from '../../../../lib/i18n/index';
import { queryValue, usePageQuery } from '../../../../lib/navigation/query';
import { allowSitePage, siteWorkspace } from '../../../../lib/navigation/workspace';
import ThemePage from '../theme/ThemePage';
import DeliveryActivity from './DeliveryActivity';

const tabLabels = {
	theme: 'nav.theme',
	activity: 'delivery.activity'
} as const satisfies Record<string, MessageKey>;
type Tab = keyof typeof tabLabels;

export default function SiteDeploymentPage() {
	const site = useCurrentSite();
	const [params, setParams] = usePageQuery();
	const workspace = site && siteWorkspace(site);
	const theme = allowSitePage(site, 'site.theme');
	const builds = allowSitePage(site, 'site.builds');
	const activity = builds || !!(workspace?.themeEnabled || workspace?.originalSiteRestorable);
	const available = { theme, activity };
	const tabs = (Object.keys(tabLabels) as Tab[]).filter((tab) => available[tab]);
	const tab = queryValue(params, 'tab');
	const requested = tab === 'theme' ? 'theme'
		: tab === 'activity' || tab === 'builds' || tab === 'tasks' || tab === 'releases' ? 'activity'
		: ['task', 'buildId', 'build', 'releaseId'].some((key) => params.has(key)) ? 'activity'
		: params.has('candidate') || params.has('version') ? 'theme'
		: parseContentTarget(params) !== undefined ? 'activity' : undefined;
	const defaultTab = activity ? 'activity' : 'theme';
	// Saving a first theme enables new tabs without interrupting the current action.
	const [entryTab] = useState<Tab>(defaultTab);
	const view = requested && available[requested] ? requested : available[entryTab] ? entryTab : defaultTab;
	const tabList = tabs.length > 1 ? (
		<PageTabs
			ariaLabel={t('nav.releases')}
			value={view}
			options={tabs.map((tab) => ({ value: tab, label: t(tabLabels[tab]) }))}
			onChange={(tab) => setParams({ tab, candidate: null, version: null, task: null, build: null, buildId: null, releaseId: null, filter: null })}
		/>
	) : null;
	const header = usePageHeader({ leading: tabList });

	if (!site) return null;
	return (
		<>
			{!header && tabList}
			{view === 'theme' && <ThemePage key={JSON.stringify([params.get('candidate'), params.get('version')])} />}
			{view === 'activity' && activity && <DeliveryActivity key={site.siteId} site={site} />}
		</>
	);
}
