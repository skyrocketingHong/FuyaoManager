import { useEffect } from 'react';
import type { ComponentType, ReactNode } from 'react';
import { Link, Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { useSyncExternalStore } from 'react';
import { Card, Result, Spin } from 'antd';
import AppShell from './components/layout/AppShell';
import SiteBoundary from './components/layout/SiteBoundary';
import SiteRoute from './components/layout/SiteRoute';
import CaddySitePage from './pages/sites/[siteId]/caddy/CaddySitePage';
import ApiPage from './pages/api-reference/ApiPage';
import { initLocale, t } from './lib/i18n/index';
import { initTheme } from './lib/theme/index';
import { initDecorationPreferences } from './lib/ui/decorationPreferences';
import { navItems } from './lib/navigation/index';
import { authDestination, requestedWorkspace, tabDestination } from './lib/navigation/query';
import { useDocumentTitle } from './lib/title/index';
import { loadSession, sessionSnapshot, subscribeSession } from './lib/session/index';
import { initTimePreferences, subscribeTime, timeSnapshot } from './lib/time/index';
import LoginPage from './pages/login/LoginPage';
import BindPasskeyPage from './pages/register-passkey/BindPasskeyPage';
import AccountSettingsPage from './pages/account/AccountSettingsPage';
import IntegrationsPage from './pages/integrations/IntegrationsPage';
import AppearancePage from './pages/appearance/AppearancePage';
import UsersPage from './pages/users/UsersPage';
import LogsPage from './pages/logs/LogsPage';
import UpdatesPage from './pages/updates/UpdatesPage';
import CaddyAppsPage from './pages/caddy/CaddyAppsPage';
import ServerPage from './pages/server/ServerPage';
import RadarServicePage from './pages/services/apple-watch-challenge-radar/RadarServicePage';
import SitesPage from './pages/sites/SitesPage';
import ThemesCatalogPage from './pages/themes/ThemesCatalogPage';
import SiteOverviewPage from './pages/sites/[siteId]/SiteOverviewPage';
import ContentSourcesPage from './pages/sites/[siteId]/content-sources/ContentSourcesPage';
import PublicPageSettings from './pages/sites/[siteId]/public-page/PublicPageSettings';
import { ContentScopeProvider } from './components/ContentScopeProvider';
import type { ContentResource } from './lib/api/content';
import SettingsPage from './pages/sites/[siteId]/settings/SettingsPage';
import PostEditorPage from './pages/content/posts/PostEditorPage';
import PostWorkspace from './pages/content/posts/PostWorkspace';
import { LegacyPostSectionRedirect, LegacyPostVocabularyRedirect } from './pages/content/posts/PostWorkspaceTabs';
import FriendsPage from './pages/content/friends/FriendsPage';
import SiteConfigPage from './pages/sites/[siteId]/config/SiteConfigPage';
import AlbumsPage from './pages/content/albums/AlbumsPage';
import FootprintsPage from './pages/content/footprints/FootprintsPage';
import SiteDeploymentPage from './pages/sites/[siteId]/releases/SiteDeploymentPage';
import { RetryButton } from 'manager-ui/buttons';
import PageBoundary from './components/PageBoundary';

function LegacyDeploymentRedirect({ tab }: { tab: 'theme' | 'builds' }) {
	const { siteId = '' } = useParams();
	const { search, hash } = useLocation();
	return <Navigate to={{ ...tabDestination(`/sites/${encodeURIComponent(siteId)}/releases`, search, tab), hash }} replace />;
}

/** Page components keyed by navigation item id; the route table consumes
 * the same metadata as the sidebar menu, so they cannot drift apart. */
const pageByNavId: Record<string, ComponentType> = {
	'content.posts': PostWorkspace,
	'content.posts.new': () => <PostEditorPage mode="new" />,
	'content.posts.edit': () => <PostEditorPage mode="edit" />,
	'content.posts.vocabulary': LegacyPostVocabularyRedirect,
	'content.posts.categories': () => <LegacyPostSectionRedirect section="categories" />,
	'content.posts.tags': () => <LegacyPostSectionRedirect section="tags" />,
	'content.posts.media': () => <LegacyPostSectionRedirect section="media" />,
	'content.albums': AlbumsPage,
	'content.footprints': FootprintsPage,
	'content.friends': FriendsPage,
	'site.sources': ContentSourcesPage,
	'site.theme-config': () => <LegacyDeploymentRedirect tab="theme" />,
	api: ApiPage,
	'site.caddy': CaddySitePage,
	sites: SitesPage,
	themes: ThemesCatalogPage,
	'site.overview': SiteOverviewPage,
	'site.public-page': PublicPageSettings,
	'site.settings': SettingsPage,
	'site.config': SiteConfigPage,
	'site.posts': PostWorkspace,
	'site.posts.new': () => <PostEditorPage mode="new" />,
	'site.posts.edit': () => <PostEditorPage mode="edit" />,
	'site.posts.vocabulary': LegacyPostVocabularyRedirect,
	'site.posts.categories': () => <LegacyPostSectionRedirect section="categories" />,
	'site.posts.tags': () => <LegacyPostSectionRedirect section="tags" />,
	'site.posts.media': () => <LegacyPostSectionRedirect section="media" />,
	'site.friends': FriendsPage,
	'site.albums': AlbumsPage,
	'site.footprints': FootprintsPage,
	'site.theme': () => <LegacyDeploymentRedirect tab="theme" />,
	'site.builds': () => <LegacyDeploymentRedirect tab="builds" />,
	'site.releases': SiteDeploymentPage,
	account: AccountSettingsPage,
	appearance: AppearancePage,
	integrations: IntegrationsPage,
	users: UsersPage,
	logs: LogsPage,
	updates: UpdatesPage,
	caddy: CaddyAppsPage,
	server: ServerPage,
	radar: RadarServicePage
};

type Status = ReturnType<typeof sessionSnapshot>['status'];

/** Only anonymous browsers may see the login page. */
function AnonymousOnly({ status, children }: { status: Status; children: ReactNode }) {
	const next = requestedWorkspace(useLocation().search);
	if (status === 'authenticated') return <Navigate to={next ?? '/sites'} replace />;
	if (status === 'restricted') return <Navigate to={authDestination('/register-passkey', next)} replace />;
	return <>{children}</>;
}

/** A restricted registration session may only reach the binding page. */
function RestrictedOnly({ status, children }: { status: Status; children: ReactNode }) {
	const next = requestedWorkspace(useLocation().search);
	if (status === 'authenticated') return <Navigate to={next ?? '/sites'} replace />;
	if (status === 'anonymous') return <Navigate to={authDestination('/login', next)} replace />;
	return <>{children}</>;
}

/** Business surfaces require a full session; the requested URL survives the detour. */
function RequireFull({ status, children }: { status: Status; children: ReactNode }) {
	const location = useLocation();
	const next = location.pathname + location.search + location.hash;
	if (status === 'anonymous') {
		return <Navigate to={authDestination('/login', next)} replace />;
	}
	if (status === 'restricted') {
		return <Navigate to={authDestination('/register-passkey', next)} replace />;
	}
	return <>{children}</>;
}

export default function App() {
	const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
	useSyncExternalStore(subscribeTime, timeSnapshot);
	useDocumentTitle(session.status);

	useEffect(() => {
		initLocale();
		const stopTheme = initTheme();
		const stopTime = initTimePreferences();
		const stopDecoration = initDecorationPreferences();
		void loadSession();
		return () => {
			stopTheme?.();
			stopTime();
			stopDecoration();
		};
	}, []);

	if (session.status === 'loading') {
		return (
			<div className="auth-screen" role="status">
				<Spin size="large" />
			</div>
		);
	}

	if (session.status === 'error') {
		return (
			<div className="auth-screen">
				<Card className="auth-card">
					<Result
						status="warning"
						title={t('session.errorTitle')}
						subTitle={t('session.errorBody')}
						extra={
							<RetryButton type="primary" onClick={() => void loadSession()} />
						}
					/>
				</Card>
			</div>
		);
	}

	const status = session.status;
	return (
		<Routes>
			<Route path="/" element={<Navigate to="/sites" replace />} />
			<Route
				path="/login"
				element={
					<AnonymousOnly status={status}>
						<LoginPage />
					</AnonymousOnly>
				}
			/>
			<Route
				path="/register-passkey"
				element={
					<RestrictedOnly status={status}>
						<BindPasskeyPage />
					</RestrictedOnly>
				}
			/>
			<Route
				path="/*"
				element={
					<RequireFull status={status}>
						<AppShell>
							<Routes>
								{navItems.map((item) => {
									const Page = pageByNavId[item.id];
									return (
											<Route
												key={item.id}
												path={item.path}
												element={
													// One boundary per route slot: a page that fails to render is
													// reported in place while the shell stays mounted.
													<PageBoundary>
														{item.adminOnly && session.user?.platformRole !== 'admin' ? (
															<Result
																status="403"
																title={t('error.forbidden')}
																extra={<Link to="/sites">{t('nav.platformHome')}</Link>}
															/>
														) : item.scope === 'site' ? (
															<SiteBoundary key={item.id}>
																<SiteRoute page={item.parentId ?? item.id}>
																	<Page />
																</SiteRoute>
															</SiteBoundary>
														) : item.id.startsWith('content.') ? (
															<ContentScopeProvider
																resource={
																	(item.parentId ?? item.id).slice('content.'.length) as ContentResource
																}
															>
																<Page />
															</ContentScopeProvider>
														) : (
															<Page />
														)}
													</PageBoundary>
												}
											/>
									);
								})}
								<Route path="*" element={<Navigate to="/sites" replace />} />
							</Routes>
						</AppShell>
					</RequireFull>
				}
			/>
		</Routes>
	);
}
