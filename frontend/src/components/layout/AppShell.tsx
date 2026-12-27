import { observeScrollEdges } from 'manager-ui/motion/scrollFade';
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
import { TechnologyBackdrop } from 'manager-ui/theme';
import { PageHeaderProvider } from 'manager-ui/forms';
import { CaddyIcon } from 'manager-ui/indicators';
import type { SidebarNavGroup, SidebarNavItem } from './SidebarNav';
import type { SidebarAction } from './SidebarActions';
import TopBar from './TopBar';
import { ProgressiveBlur } from 'manager-ui/cards';
import { usePlatformDecoration } from '../decoration/PlatformDecoration';
import Sidebar from './Sidebar';
import { useDesktopSidebarMode, useNarrowSidebar } from './sidebarMode';
import { queryValue } from '../../lib/navigation/query';
import { allowSitePage } from '../../lib/navigation/workspace';

const navIcons: Partial<Record<string, IconName>> = {
	api: 'code2',
	themes: 'palette',
	integrations: 'monitor',
	users: 'usersRound',
	logs: 'scrollText',
	server: 'panelsTopLeft',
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
		icon: (item.id === 'site.caddy' || item.id === 'caddy') ? <CaddyIcon size={20} /> : icon ? <Icon name={icon} size={20} /> : undefined
	};
}

export default function AppShell({ children }: { children: ReactNode }) {
	const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
	const siteList = useSyncExternalStore(subscribeSiteList, siteListSnapshot);
	const { sidebarHoverExpand } = useSyncExternalStore(subscribeTheme, themeSnapshot);
	useSyncExternalStore(subscribeI18n, i18nSnapshot);
	const { pathname, search, key } = useLocation();
	// React Router uses POP for both Back and Forward. Compare the browser
	// entry indices at commit time, after any draft blocker has resolved.
	const previousIndex = useRef(0);
	useLayoutEffect(() => {
		const root = document.documentElement;
		const index = window.history.state?.idx ?? 0;
		root.dataset.pageDirection = index < previousIndex.current ? 'back' : 'forward';
		previousIndex.current = index;
		return () => { delete root.dataset.pageDirection; };
	}, [key]);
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

	const { mode: desktopMode, toggle: toggleDesktopMode } = useDesktopSidebarMode();
	const narrow = useNarrowSidebar();
	const [overlay, setOverlay] = useState(false);
	const sidebarToggle = useRef<HTMLButtonElement>(null);
	const showingOverlay = narrow && overlay;
	const sidebarMode = narrow ? (showingOverlay ? 'expanded' : 'icons') : desktopMode;
	useLayoutEffect(() => setOverlay(false), [narrow, pathname]);
	function dismissOverlay() {
		setOverlay(false);
		sidebarToggle.current?.focus({ preventScroll: true });
	}
	useEffect(() => {
		if (!showingOverlay) return;
		const escape = (event: KeyboardEvent) => {
			if (event.key === 'Escape' && !event.defaultPrevented &&
				!(event.target instanceof Element && event.target.closest('[role="menu"], [role="dialog"]'))) dismissOverlay();
		};
		window.addEventListener('keydown', escape);
		return () => window.removeEventListener('keydown', escape);
	}, [showingOverlay]);
	const sidebarId = useId();
	const sidebarExpanded = sidebarMode === 'expanded';
	const sidebarAction = t(sidebarExpanded ? 'app.collapseSidebar' : 'app.expandSidebar');
	const sidebarButton = (
		<button
			type="button"
			ref={sidebarToggle}
			className="sidebar-mode-button"
			aria-label={sidebarAction}
			aria-expanded={sidebarExpanded}
			aria-controls={sidebarId}
			title={sidebarAction}
			onClick={(event) => {
				event.currentTarget.focus({ preventScroll: true });
				if (narrow) setOverlay(!showingOverlay);
				else toggleDesktopMode(event.detail === 0);
			}}
		>
			<Icon name={sidebarExpanded ? 'panelLeftClose' : 'panelLeftOpen'} size={18} />
		</button>
	);

	const match = matchRoute(pathname);
	const pageName = match ? t(match.item.titleKey) : undefined;
	const editor = match?.item.id.endsWith('.posts.edit') || match?.item.id.endsWith('.posts.new');
	const decoration = usePlatformDecoration(session.status === 'authenticated', authGeneration, editor);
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
	// An origin is a navigation hint only. Resolve it against the signed-in user's site list.
	if (match?.item.id.startsWith('content.')) {
		const origin = queryValue(new URLSearchParams(search), 'fromSite');
		const source = siteList.sites.find((item) => item.siteId === origin);
		const page = (match.item.parentId ?? match.item.id).replace(/^content\./, 'site.');
		const destination = navItems.find((item) => item.id === page);
		if (source && destination && allowSitePage(source, page)) {
			actions.push({
				key: 'source-site',
				label: t('nav.backToSite', { name: source.name }),
				icon: <Icon name="arrowLeft" size={20} />,
				to: itemPath(destination, source.siteId)
			});
		}
	}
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
			<Layout className="app-shell" data-sidebar={sidebarMode} data-sidebar-overlay={showingOverlay ? '' : undefined}>
				<TechnologyBackdrop />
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
						dismissOverlay={showingOverlay ? dismissOverlay : undefined}
						navigationSlot={sidebarButton}
						scopeSlot={scopeSlot}
						decorationSlot={decoration.control}
					/>
					<div className="workspace-surface" inert={showingOverlay}>
						<Layout.Content id="workspace" ref={workspaceRef} tabIndex={-1} aria-label={pageName} className="shell-content">
							{children}
						</Layout.Content>
						<ProgressiveBlur className="scroll-edge-blur" edge="bottom" />
					</div>
				</Layout>
				{decoration.overlay}
			</Layout>
		</PageHeaderProvider>
	);
}
