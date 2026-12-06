import { observeScrollEdges } from '../../lib/ui/scrollFade';
import { pageTransitionSupported, useSharedPageTitle } from '../../lib/navigation/pageTransition';
// SideMenu's brand → location → actions → scrolling menu → footer skeleton
// from robot-platform; modules here consume the manager's own site metadata.
import {
	useEffect,
	useId,
	useLayoutEffect,
	useRef,
	useState,
	useSyncExternalStore,
	type ReactNode
} from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Layout, Tooltip } from 'antd';
import Icon, { type IconName } from '../icons/Icon';
import { i18nSnapshot, subscribeI18n, t } from '../../lib/i18n/index';
import { sessionSnapshot, subscribeSession } from '../../lib/session/index';
import { currentAuthGeneration } from '../../lib/api/client';
import { loadSiteList, siteListSnapshot, subscribeSiteList } from '../../lib/sites/site-list';
import { subscribeTheme, themeSnapshot } from '../../lib/theme/index';
import {
	itemPath,
	matchRoute,
	navItems,
	selectedPath,
	siteNavGroups,
	platformNavGroups
} from '../../lib/navigation/index';
import { PageHeaderProvider } from '../PageHeader';
import type { SidebarNavGroup, SidebarNavItem } from './SidebarNav';
import type { SidebarAction } from './SidebarActions';
import TopBar from './TopBar';
import { ProgressiveBlur } from './ProgressiveBlur';
import { usePlatformDecoration } from '../decoration/PlatformDecoration';
import CaddyIcon from '../CaddyIcon';
import Sidebar from './Sidebar';
import { readSidebarMode, useNarrowSidebar, writeSidebarMode } from './sidebarMode';
import { allowSitePage } from '../../lib/navigation/workspace';

const navIcons: Partial<Record<string, IconName>> = {
	api: 'code2',
	themes: 'palette',
	appearance: 'monitor',
	users: 'usersRound',
	logs: 'scrollText',
	updates: 'rocket',
	radar: 'layoutGrid',
	'site.settings': 'settings',
	'site.config': 'listChecks',
	'site.sources': 'link2',
	'site.public-page': 'globe',
	'site.releases': 'rocket',
	'site.posts': 'posts',
	'site.albums': 'albums',
	'site.footprints': 'footprints',
	'site.friends': 'friends'
};

function menuEntry(itemId: string, siteId: string | null): SidebarNavItem {
	const item = navItems.find((entry) => entry.id === itemId);
	if (!item) throw new Error(`unknown navigation item ${itemId}`);
	const icon = navIcons[item.id.replace(/^content\./, 'site.')];
	return {
		to: itemPath(item, siteId),
		label: t(item.titleKey),
		icon: item.id === 'site.caddy' ? <CaddyIcon /> : icon ? <Icon name={icon} size={20} /> : undefined
	};
}

export default function AppShell({ children }: { children: ReactNode }) {
	const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
	const siteList = useSyncExternalStore(subscribeSiteList, siteListSnapshot);
	const { sidebarHoverExpand } = useSyncExternalStore(subscribeTheme, themeSnapshot);
	useSyncExternalStore(subscribeI18n, i18nSnapshot);
	const { pathname } = useLocation();
	const workspaceRef = useRef<HTMLElement>(null);
	const previousPath = useRef(pathname);
	useLayoutEffect(() => {
		if (previousPath.current !== pathname && document.activeElement === document.body) {
			workspaceRef.current?.focus({ preventScroll: true });
		}
		previousPath.current = pathname;
	}, [pathname]);
	useEffect(() => {
		const node = workspaceRef.current;
		if (node) return observeScrollEdges(node);
	}, []);
	const authGeneration = currentAuthGeneration();
	useEffect(() => {
		if (session.status === 'authenticated') void loadSiteList();
	}, [session.status, session.user?.id, authGeneration]);

	const [desktopMode, setDesktopMode] = useState(readSidebarMode);
	const narrow = useNarrowSidebar();
	const sidebarMode = narrow ? 'icons' : desktopMode;
	const sidebarId = useId();
	const sidebarExpanded = sidebarMode === 'expanded';
	const sidebarAction = t(sidebarExpanded ? 'app.collapseSidebar' : 'app.expandSidebar');
	const sidebarButton = !narrow && (
		<button
			type="button"
			className="sidebar-mode-button"
			aria-label={sidebarAction}
			aria-expanded={sidebarExpanded}
			aria-controls={sidebarId}
			title={sidebarAction}
			onClick={(event) => {
				const next = sidebarExpanded ? 'icons' : 'expanded';
				writeSidebarMode(next);
				setDesktopMode(next);
				event.currentTarget.focus({ preventScroll: true });
			}}
		>
			<Icon name={sidebarExpanded ? 'panelLeftClose' : 'panelLeftOpen'} size={18} />
		</button>
	);

	const match = matchRoute(pathname);
	const pageName = match ? t(match.item.titleKey) : undefined;
	const editor = match?.item.id.endsWith('.posts.edit') || match?.item.id.endsWith('.posts.new');
	const decoration = usePlatformDecoration(session.status === 'authenticated' && !editor, authGeneration);
	const siteId = match?.item.scope === 'site' ? match.siteId : null;
	const currentSite = siteId ? siteList.sites.find((site) => site.siteId === siteId) : null;
	const sitePath = siteId ? `/sites/${siteId}` : '';
	const siteTitleRef = useSharedPageTitle('/sites', sitePath, !!currentSite?.name);
	const animateOverviewReturn = match?.item.id === 'site.overview' && pageTransitionSupported(true);
	const menuGroups: SidebarNavGroup[] = [];
	for (const group of siteId ? siteNavGroups : platformNavGroups) {
		const children = navItems
			.filter(
				(item) =>
					item.scope === (siteId ? 'site' : 'platform') &&
					item.group === group.id &&
					item.menu !== false &&
					(item.scope !== 'site' || allowSitePage(currentSite, item.id)) &&
					(!item.adminOnly || session.user?.platformRole === 'admin')
			)
			.map((item) => menuEntry(item.id, siteId));
		if (children.length) menuGroups.push({ key: group.id, label: t(group.titleKey), items: children });
	}
	const actions: SidebarAction[] = [
		{
			key: 'platform-home',
			label: t(siteId ? 'nav.returnPlatform' : 'nav.platformHome'),
			icon: siteId ? <Icon name="arrowLeft" size={20} /> : <Icon name="layoutDashboard" size={20} />,
			trailing: siteId ? undefined : <Icon name="chevronRight" size={14} />,
			active: pathname === '/sites',
			to: '/sites',
			viewTransition: animateOverviewReturn || undefined
		}
	];
	if (siteId)
		actions.push({
			key: 'site-overview',
			label: t('nav.overview'),
			icon: <Icon name="layoutDashboard" size={20} />,
			active: match?.item.id === 'site.overview',
			to: `/sites/${siteId}`
		});
	const selected = selectedPath(pathname);
	const location = currentSite?.name ?? (siteId ? t('nav.overview') : undefined);

	const scopeSlot = siteId && location && !sidebarExpanded
		? (
			<Tooltip title={location} trigger={['hover', 'focus']}>
				<Link to={sitePath} className="topbar-location" ref={siteTitleRef}>{location}</Link>
			</Tooltip>
		)
		: undefined;

	return (
		<PageHeaderProvider scope={`${session.user?.id ?? 'anon'}:${pathname}`}>
			<a className="skip-workspace" href="#workspace">
				{t('app.skipWorkspace')}
			</a>
			<Layout className="app-shell" data-sidebar={sidebarMode}>
				<Sidebar
					id={sidebarId}
					mode={sidebarMode}
					hoverExpand={!narrow && sidebarHoverExpand}
					location={location}
					locationRef={sidebarExpanded ? siteTitleRef : undefined}
					actions={actions}
					menuGroups={menuGroups}
					selected={selected}
				/>
				<Layout className="shell-main">
					<TopBar
						compactNavigation={narrow}
						navigationSlot={sidebarButton}
						scopeSlot={scopeSlot}
						decorationSlot={decoration.control}
						pageName={pageName}
					/>
					<div className="workspace-surface">
						<Layout.Content id="workspace" ref={workspaceRef} tabIndex={-1} aria-label={pageName} className="shell-content">
							{children}
						</Layout.Content>
						<ProgressiveBlur edge="bottom" />
					</div>
				</Layout>
				{decoration.overlay}
			</Layout>
		</PageHeaderProvider>
	);
}
