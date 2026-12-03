import { useState } from 'react';
import { useCurrentSite } from '../../../../components/layout/SiteBoundary';
import { PageTabs, usePageHeader } from '../../../../components/PageHeader';
import { parseContentTarget } from '../../../../lib/api/content-workflow';
import { t, type MessageKey } from '../../../../lib/i18n/index';
import { queryChoice, usePageQuery } from '../../../../lib/navigation/query';
import { allowSitePage, siteWorkspace } from '../../../../lib/navigation/workspace';
import BuildsPage from '../builds/BuildsPage';
import ThemePage from '../theme/ThemePage';
import DeploymentTasksPage from './DeploymentTasksPage';
import ReleasesPage from './ReleasesPage';

const tabLabels = {
	theme: 'nav.theme',
	builds: 'nav.builds',
	tasks: 'delivery.tasks',
	releases: 'delivery.history'
} as const satisfies Record<string, MessageKey>;
type Tab = keyof typeof tabLabels;

const focusTabs: [string, Tab][] = [
	['task', 'tasks'],
	['buildId', 'builds'],
	['build', 'releases'],
	['releaseId', 'releases'],
	['candidate', 'theme'],
	['version', 'theme']
];

export default function SiteDeploymentPage() {
	const site = useCurrentSite();
	const [params, setParams] = usePageQuery();
	const workspace = site && siteWorkspace(site);
	const theme = allowSitePage(site, 'site.theme');
	const builds = allowSitePage(site, 'site.builds');
	const tasks = !!workspace && (workspace.themeEnabled || workspace.buildable);
	const releases = tasks || !!(workspace?.staticPackageUpload || workspace?.staticPackageHistory || workspace?.originalSiteRestorable);
	const available = { theme, builds, tasks, releases };
	const tabs = (Object.keys(tabLabels) as Tab[]).filter((tab) => available[tab]);
	const focused = focusTabs.find(([key]) => params.has(key))?.[1];
	const requested = focused ?? (parseContentTarget(params) !== undefined ? 'tasks' : undefined);
	const defaultTab = theme && !builds ? 'theme' : releases ? 'releases' : tabs[0] ?? 'theme';
	// Saving a first theme enables new tabs without interrupting the current action.
	const [entryTab] = useState<Tab>(defaultTab);
	const fallback = requested && available[requested] ? requested : available[entryTab] ? entryTab : defaultTab;
	const view = queryChoice(params, 'tab', tabs, fallback);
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
			{view === 'builds' && <BuildsPage />}
			{view === 'tasks' && <DeploymentTasksPage site={site} />}
			{view === 'releases' && <ReleasesPage />}
		</>
	);
}
