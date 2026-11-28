import { observeScrollEdges } from '../../lib/ui/scrollFade';
// SideMenu's brand → location → actions → scrolling menu → footer skeleton
// from robot-platform; modules here consume the manager's own site metadata.
import {
	useCallback,
	useEffect,
	useRef,
	useState,
	useSyncExternalStore,
	type MouseEvent,
	type ReactNode
} from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Button, Drawer, Layout, Tooltip } from 'antd';
import Icon, { type IconName } from '../icons/Icon';
import { i18nSnapshot, subscribeI18n, t } from '../../lib/i18n';
import { sessionSnapshot, subscribeSession } from '../../lib/session';
import { currentAuthGeneration } from '../../lib/api/client';
import { loadSiteList, siteListSnapshot, subscribeSiteList } from '../../lib/sites/site-list';
import {
	itemPath,
	matchRoute,
	navItems,
	selectedPath,
	siteNavGroups,
	platformNavGroups
} from '../../lib/navigation';
import { PageHeaderProvider } from '../PageHeader';
import SidebarContent from './SidebarContent';
import type { SidebarNavGroup, SidebarNavItem } from './SidebarNav';
import type { SidebarAction } from './SidebarActions';
import TopBar from './TopBar';
import CaddyIcon from '../CaddyIcon';
import DesktopSidebar from './DesktopSidebar';
import AccountMenu from './AccountMenu';
import { readSidebarMode, writeSidebarMode, type SidebarMode } from './sidebarMode';
import { allowSitePage } from '../../lib/navigation/workspace';

/**
 * The shell switches to the navigation drawer below 992px. This query must
 * stay in lockstep with the CSS media queries (shell.css, sidebar.css,
 * pages.css use the same 991px boundary).
 */
export const NARROW_MEDIA_QUERY = '(max-width: 991px)';

const navIcons: Partial<Record<string, IconName>> = {
	api: 'code2',
	themes: 'palette',
	appearance: 'palette',
	users: 'usersRound',
	logs: 'scrollText',
	updates: 'rocket',
	'site.settings': 'settings',
	'site.config': 'userRound',
	'site.theme': 'palette',
	'site.theme-config': 'palette',
	'site.sources': 'link2',
	'site.builds': 'hammer',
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
	useSyncExternalStore(subscribeI18n, i18nSnapshot);
	const { pathname } = useLocation();
	const workspaceRef = useRef<HTMLElement>(null);
	const article = /^\/(?:sites\/[^/]+|content)\/posts(?:\/|$)/.test(pathname);
	useEffect(() => {
		const node = workspaceRef.current;
		if (node && !article) return observeScrollEdges(node);
	}, [article, pathname]);
	const authGeneration = currentAuthGeneration();
	useEffect(() => {
		if (session.status === 'authenticated') void loadSiteList();
	}, [session.status, session.user?.id, authGeneration]);

	const [sidebarMode, setSidebarMode] = useState(readSidebarMode);
	const sidebarButtonRef = useRef<HTMLButtonElement>(null);
	const restoreSidebarFocus = useRef(false);
	useEffect(() => {
		if (!restoreSidebarFocus.current) return;
		restoreSidebarFocus.current = false;
		sidebarButtonRef.current?.focus({ preventScroll: true });
	}, [sidebarMode]);

	const changeSidebarMode = (next: SidebarMode) => {
		restoreSidebarFocus.current = true;
		writeSidebarMode(next);
		setSidebarMode(next);
	};
	const sidebarExpanded = sidebarMode === 'expanded';
	const sidebarAction = t(sidebarExpanded ? 'app.collapseSidebar' : 'app.expandSidebar');
	const sidebarButton = (
		<button
			ref={sidebarButtonRef}
			type="button"
			className="sidebar-mode-button"
			aria-label={sidebarAction}
			title={sidebarAction}
			onClick={() => changeSidebarMode(sidebarExpanded ? 'icons' : 'expanded')}
		>
			<Icon name={sidebarExpanded ? 'panelLeftClose' : 'panelLeftOpen'} size={18} />
		</button>
	);

	// Narrow-viewport state: mirror the CSS breakpoint and follow live
	// viewport changes so the Sider and the Drawer never mount together.
	const [narrow, setNarrow] = useState(() => window.matchMedia(NARROW_MEDIA_QUERY).matches);
	useEffect(() => {
		const query = window.matchMedia(NARROW_MEDIA_QUERY);
		const onMediaChange = (event: MediaQueryListEvent) => setNarrow(event.matches);
		query.addEventListener('change', onMediaChange);
		setNarrow(query.matches);
		return () => query.removeEventListener('change', onMediaChange);
	}, []);
	// A viewport-width change always resets the drawer (a re-entered narrow
	// viewport starts closed), and a successful route change closes it —
	// blocked navigation keeps the drawer open.
	const [navOpen, setNavOpen] = useState(false);
	useEffect(() => {
		setNavOpen(false);
	}, [narrow, pathname]);
	const closeNavigation = useCallback(() => setNavOpen(false), []);

	const match = matchRoute(pathname);
	const siteId = match?.item.scope === 'site' ? match.siteId : null;
	const currentSite = siteId ? siteList.sites.find((site) => site.siteId === siteId) : null;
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
			to: '/sites'
		}
	];
	if (siteId)
		actions.push({
			key: 'site-overview',
			label: t('nav.overview'),
			icon: <Icon name="globe" size={20} />,
			active: match?.item.id === 'site.overview',
			to: `/sites/${siteId}`
		});
	const selected = selectedPath(pathname);
	const location = currentSite?.name ?? (siteId ? t('nav.overview') : undefined);

	const handleNavigationClick = (event: MouseEvent<HTMLAnchorElement>, to: string) => {
		if (
			to === pathname &&
			event.button === 0 &&
			!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey
		) {
			event.preventDefault();
			closeNavigation();
		}
	};

	const sidebarContent = { location, actions, menuGroups, selected, onNavigationClick: handleNavigationClick };

	// The drawer's native focus lifecycle covers open and leave: rc-drawer
	// captures the opener during the open commit (layout phase, before the
	// autofocus) and restores it when the drawer leaves; the focus trap walks
	// Tab into the content; unmounting on the breakpoint switch cleans mask
	// and scroll lock without touching focus.
	const menuButton = (
		<Button
			className="topbar-icon"
			type="text"
			icon={<Icon name="menu" size={16} />}
			aria-label={t('app.openNavigation')}
			aria-haspopup="dialog"
			aria-expanded={navOpen}
			onClick={() => setNavOpen(true)}
		/>
	);

	const navigationSlot = narrow
		? menuButton
		: sidebarMode === 'hidden'
			? sidebarButton
			: sidebarMode === 'icons'
				? (
					<>
						<img className="topbar-brand-mark" src="/favicon.svg" alt={t('app.title')} width={28} height={28} />
						<button
							type="button"
							className="sidebar-mode-button topbar-hide-sidebar"
							aria-label={t('app.hideSidebar')}
							title={t('app.hideSidebar')}
							onClick={() => changeSidebarMode('hidden')}
						>
							<Icon name="panelLeftDashed" size={16} />
						</button>
					</>
				)
				: undefined;
	const scopeSlot = siteId && location && (narrow || !sidebarExpanded)
		? (
			<Tooltip title={location} trigger={['hover', 'focus']}>
				<Link to={`/sites/${siteId}`} className="topbar-location">{location}</Link>
			</Tooltip>
		)
		: undefined;

	return (
		<PageHeaderProvider scope={`${session.user?.id ?? 'anon'}:${pathname}`}>
			<a className="skip-workspace" href="#workspace">
				{t('app.skipWorkspace')}
			</a>
			<Layout className="app-shell" data-sidebar={sidebarMode}>
				{!narrow && sidebarMode !== 'hidden' && (
					<DesktopSidebar
						mode={sidebarMode}
						modeButton={sidebarButton}
						{...sidebarContent}
					/>
				)}
				<Layout className="shell-main">
					<TopBar
						navigationSlot={navigationSlot}
						scopeSlot={scopeSlot}
						pageName={match ? t(match.item.titleKey) : undefined}
						accountSlot={!narrow && sidebarMode === 'hidden' ? <AccountMenu compact /> : undefined}
					/>
					<Layout.Content id="workspace" ref={workspaceRef} tabIndex={-1} className="shell-content" data-workspace={article ? 'article' : 'console'}>
						{children}
					</Layout.Content>
					<div className="workspace-scroll-edge" aria-hidden="true" />
				</Layout>
			</Layout>
			{narrow && (
				<Drawer
					rootClassName="nav-drawer"
					placement="left"
					size={320}
					open={navOpen}
					onClose={closeNavigation}
					aria-label={t('app.navigation')}
					classNames={{ section: 'drawer-sidebar-surface', body: 'drawer-sidebar' }}
				>
					<SidebarContent {...sidebarContent} accountEnabled={navOpen} />
				</Drawer>
			)}
		</PageHeaderProvider>
	);
}
