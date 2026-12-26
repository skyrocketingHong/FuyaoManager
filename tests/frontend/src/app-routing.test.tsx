/**
 * App-level routing tests: the three authentication states drive guards,
 * deep links render the right site scope with the right menu selection, and
 * an unknown site shows its own state instead of bouncing to the list.
 */
// @vitest-environment jsdom
import { describe, expect, it, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup, act, fireEvent, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { ConfigProvider } from 'antd';
import zh from '../../../frontend/src/lib/i18n/locales/zh-CN.json';
import type { Site } from '../../../frontend/src/lib/api/management';

const alice = {
	id: '11111111-1111-1111-1111-111111111111',
	username: 'alice',
	displayName: 'Alice',
	platformRole: 'admin'
};
const siteAbc: Site = {
	kind: 'theme',
	siteId: 'abc',
	slug: 'abc',
	visibility: 'private',
	provisionState: 'ready',
	name: 'ABC Site',
	description: '',
	defaultLocale: 'zh-CN',
	role: 'owner',
	settingsRevision: 1,
	createdAt: '2026-01-01T00:00:00Z',
	updatedAt: '2026-01-01T00:00:00Z'
};

let mockSession: {
	status: string;
	user: typeof alice | null;
	platformInitialized: boolean;
	passkeyBound: boolean;
	passkeyAvailable: boolean;
};

vi.mock('../../../frontend/src/lib/session/index', () => ({
	subscribeSession: () => () => undefined,
	sessionSnapshot: () => mockSession,
	signInWithCode: vi.fn(),
	signInWithPasskey: vi.fn(),
	bindPasskey: vi.fn(),
	signOut: vi.fn(),
	loadSession: vi.fn()
}));

let mockSiteListState: { status: string; sites: (typeof siteAbc)[]; errorKey: null };
vi.mock('../../../frontend/src/lib/sites/site-list', () => ({
	subscribeSiteList: () => () => undefined,
	siteListSnapshot: () => mockSiteListState,
	loadSiteList: vi.fn(),
	upsertSite: vi.fn()
}));

const getSite = vi.fn();
const getPost = vi.fn();
const getPostTaxonomy = vi.fn();
const getPostVocabulary = vi.fn();
const listPostMedia = vi.fn();
const apiRequest = vi.fn();
vi.mock('../../../frontend/src/lib/api/management', () => ({
	getSite: (...args: unknown[]) => getSite(...args),
	getPost: (...args: unknown[]) => getPost(...args),
	getPostTaxonomy: (...args: unknown[]) => getPostTaxonomy(...args),
	getPostVocabulary: (...args: unknown[]) => getPostVocabulary(...args),
	listPostMedia: (...args: unknown[]) => listPostMedia(...args)
}));
vi.mock('../../../frontend/src/lib/api/client', async (original) => ({
	...(await original<typeof import('../../../frontend/src/lib/api/client')>()),
	currentAuthGeneration: () => 0,
	api: (...args: unknown[]) => apiRequest(...args)
}));

// Marker doubles keep the test focused on routing, not page internals.
vi.mock('../../../frontend/src/pages/login/LoginPage', () => ({ default: () => <div>page-login</div> }));
vi.mock('../../../frontend/src/pages/account/AccountSettingsPage', () => ({
	default: () => <div>page-account</div>
}));
vi.mock('../../../frontend/src/pages/register-passkey/BindPasskeyPage', () => ({ default: () => <div>page-bind</div> }));
vi.mock('../../../frontend/src/pages/sites/SitesPage', async () => {
	const { useState } = await import('react');
	const { t } = await import('../../../frontend/src/lib/i18n/index');
	return {
		default: function SitesMarker() {
			const [draft, setDraft] = useState('initial');
			return (
				<div>
					<span>page-sites</span>
					<label>
						{t('common.save')}
						<input
							aria-label="draft-value"
							value={draft}
							onChange={(event) => setDraft(event.target.value)}
						/>
					</label>
				</div>
			);
		}
	};
});
vi.mock('../../../frontend/src/pages/themes/ThemesCatalogPage', () => ({ default: () => <div>page-themes</div> }));
vi.mock('../../../frontend/src/pages/users/UsersPage', () => ({ default: () => <div>page-users</div> }));
vi.mock('../../../frontend/src/pages/logs/LogsPage', () => ({ default: () => <div>page-logs</div> }));
vi.mock('../../../frontend/src/pages/integrations/IntegrationsPage', () => ({ default: () => <div>page-integrations</div> }));
vi.mock('../../../frontend/src/pages/appearance/AppearancePage', () => ({ default: () => <div>page-appearance</div> }));
vi.mock('../../../frontend/src/pages/api-reference/ApiPage', () => ({ default: () => <div>page-api</div> }));
vi.mock('../../../frontend/src/pages/sites/[siteId]/SiteDetailPage', () => ({ default: () => <div>page-overview</div> }));
vi.mock('../../../frontend/src/pages/sites/[siteId]/settings/SettingsPage', () => ({ default: () => <div>page-settings</div> }));
vi.mock('../../../frontend/src/pages/sites/[siteId]/config/SiteConfigPage', () => ({ default: () => <div>page-config</div> }));
vi.mock('../../../frontend/src/pages/content/posts/PostsPage', () => ({ default: () => <div>page-posts</div> }));
vi.mock('../../../frontend/src/pages/content/friends/FriendsPage', () => ({ default: () => <div>page-friends</div> }));
vi.mock('../../../frontend/src/pages/content/albums/AlbumsPage', () => ({ default: () => <div>page-albums</div> }));
vi.mock('../../../frontend/src/pages/content/footprints/FootprintsPage', () => ({ default: () => <div>page-footprints</div> }));
vi.mock('../../../frontend/src/pages/sites/[siteId]/releases/SiteDeploymentPage', () => ({
	default: () => <div>page-releases</div>
}));

import App from '../../../frontend/src/App';
import { setLocale } from '../../../frontend/src/lib/i18n/index';

beforeAll(() => {
	if (!window.matchMedia) {
		Object.defineProperty(window, 'matchMedia', {
			writable: true,
			value: (query: string) => ({
				matches: false,
				media: query,
				onchange: null,
				addListener: () => undefined,
				removeListener: () => undefined,
				addEventListener: () => undefined,
				removeEventListener: () => undefined,
				dispatchEvent: () => false
			})
		});
	}
});

beforeEach(() => {
	vi.clearAllMocks();
	localStorage.clear();
	setLocale('zh-CN');
	mockSiteListState = { status: 'ready', sites: [siteAbc], errorKey: null };
	getSite.mockResolvedValue(siteAbc);
	listPostMedia.mockResolvedValue({ items: [], canEdit: true });
	getPostTaxonomy.mockResolvedValue({
		directories: [],
		categories: [],
		tags: [],
		postCount: 0,
		canEdit: true
	});
	getPostVocabulary.mockResolvedValue({
		vocabulary: { version: 1, categories: [], tags: [], canEdit: true, digest: 'sha256:' + 'a'.repeat(64) },
		etag: '"vocabulary"'
	});
	getPost.mockResolvedValue({
		post: {
			path: 'tech/hello.md',
			category: 'tech',
			slug: 'hello',
			title: 'Loaded article',
			date: '2026-01-01',
			draft: false,
			body: 'Body',
			digest: 'sha256:' + 'a'.repeat(64)
		},
		etag: '"sha256:' + 'a'.repeat(64) + '"'
	});
	apiRequest.mockImplementation(async (_method: string, path: string) => {
		if (path === '/api/v1/content')
			return {
				data: {
					canEdit: true,
					counts: { posts: 0, albums: 0, photos: 0, places: 0, friends: 0 },
					amap: {}
				},
				etag: null
			};
		if (path.endsWith('/content-sources'))
			return {
				data: {
					sources: {
						posts: 'independent',
						albums: 'independent',
						footprints: 'independent',
						friends: 'independent'
					},
					revision: 1
				},
				etag: '"sources-1"'
			};
		if (path.endsWith('/overview'))
			return {
				data: {
					counts: { posts: 0, albums: 0, photos: 0, places: 0, friends: 0 },
					sources: {},
					hasCaddy: false,
					analytics: {
						configured: false,
						available: false,
						provider: 'cloudflare',
						cache: 'unknown',
						latest: null
					},
					theme: { selected: false, theme: null }
				},
				etag: null
			};
		return { data: {}, etag: null };
	});
	window.history.pushState({}, '', '/');
	const NativeRequest = globalThis.Request;
	vi.stubGlobal(
		'Request',
		class extends NativeRequest {
			constructor(input: RequestInfo | URL, init?: RequestInit) {
				super(input, init ? { ...init, signal: undefined } : init);
			}
		}
	);
});

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

function authenticated() {
	mockSession = {
		status: 'authenticated',
		user: alice,
		platformInitialized: true,
		passkeyBound: true,
		passkeyAvailable: true
	};
}

function renderAt(path: string) {
	const router = createMemoryRouter([{ path: '*', element: <App /> }], { initialEntries: [path] });
	return { ...render(
		<ConfigProvider>
			<RouterProvider router={router} />
		</ConfigProvider>
	), router };
}

describe('guards', () => {
	it('redirects an anonymous browser from business routes to login', async () => {
		mockSession = {
			status: 'anonymous',
			user: null,
			platformInitialized: true,
			passkeyBound: false,
			passkeyAvailable: true
		};
		renderAt('/sites/abc/posts');
		await waitFor(() => expect(screen.getByText('page-login')).toBeDefined());
	});

	it('confines a restricted session to the binding page', async () => {
		mockSession = {
			status: 'restricted',
			user: alice,
			platformInitialized: true,
			passkeyBound: false,
			passkeyAvailable: true
		};
		renderAt('/sites');
		await waitFor(() => expect(screen.getByText('page-bind')).toBeDefined());
	});

	it('sends an authenticated session away from /login to the sites list', async () => {
		authenticated();
		renderAt('/login');
		await waitFor(() => expect(screen.getByText('page-sites')).toBeDefined());
	});
});

describe('deep links and menu selection', () => {
	beforeEach(() => authenticated());

	it('opens the public page and Caddy workspaces for the registered site', async () => {
		const publicSite: Site = {
			...siteAbc,
			name: 'Public access',
			kind: 'public_page',
			workspace: {
				themeEnabled: false, themeSelectable: false, buildable: false, deployable: false,
				hasCaddy: true, publicPage: true
			}
		};
		const otherSite = { ...siteAbc, siteId: 'other' };
		mockSiteListState.sites = [publicSite, otherSite];
		getSite.mockImplementation(async (id: string) => id === publicSite.siteId ? publicSite : otherSite);
		const fallback = apiRequest.getMockImplementation()!;
		const path = '/api/v1/sites/abc/public-page';
		apiRequest.mockImplementation(async (method: string, url: string, ...rest: unknown[]) => {
			if (url === path) return {
				data: {
					title: 'FuyaoManager', noticePreset: 'internal-network', notice: '',
					template: 'centered', background: 'aurora', colorScheme: 'system'
				},
				etag: '"public-settings"'
			};
			return fallback(method, url, ...rest);
		});
		const { router } = renderAt('/sites/abc');
		const overview = within(await screen.findByRole('region', { name: 'Public access' }));
		expect(overview.getByRole('link', { name: zh['nav.caddy'] }).getAttribute('href')).toBe('/sites/abc/caddy');
		expect(screen.queryByRole('link', { name: zh['nav.builds'] })).toBeNull();
		fireEvent.click(overview.getByRole('link', { name: zh['nav.publicPage'] }));
		expect(await screen.findByDisplayValue('FuyaoManager')).toBeDefined();
		expect(apiRequest).toHaveBeenCalledWith('GET', path, expect.anything());
		expect(document.querySelector('.sidebar-nav [aria-current="page"]')?.textContent).toContain(zh['nav.publicPage']);
		await act(async () => router.navigate('/sites/other/public-page'));
		expect(await screen.findByText(zh['caddy.unsupportedPage'])).toBeDefined();
		expect(apiRequest.mock.calls.some(([, url]) => url === '/api/v1/sites/other/public-page')).toBe(false);
	}, 15000);

	it.each([
		['/content/posts/vocabulary?view=categories', '/content/posts?tab=categories'],
		['/content/posts/vocabulary?view=tags', '/content/posts?tab=tags'],
		['/sites/abc/posts/vocabulary?view=categories', '/sites/abc/posts?tab=categories'],
		['/sites/abc/posts/vocabulary?view=tags', '/sites/abc/posts?tab=tags']
	])('redirects the legacy taxonomy URL to its route', async (legacy, expected) => {
		const { router } = renderAt(legacy);
		await waitFor(() => expect(router.state.location.pathname + router.state.location.search).toBe(expected));
		await waitFor(() => expect(getPostVocabulary).toHaveBeenCalled());
	});

	it('renders the real post editor inside the site shell and retries a failed read', async () => {
		getPost.mockRejectedValueOnce(new Error('offline'));
		renderAt('/sites/abc/posts/tech%2Fhello.md/edit');
		await waitFor(() => expect(getPost).toHaveBeenCalledWith('abc', 'tech/hello.md'));
		const retry = await screen.findByRole('button', {
			name: (name) => name.replace(/\s/g, '') === zh['common.retry']
		});
		fireEvent.click(retry);
		expect(((await screen.findByLabelText(zh['posts.fieldTitle'])) as HTMLInputElement).value).toBe(
			'Loaded article'
		);
		expect(getPost).toHaveBeenLastCalledWith('abc', 'tech/hello.md');
		const topbar = document.querySelector('.topbar');
		expect(topbar?.textContent?.replace(/\s/g, '')).toContain(zh['common.save']);
		expect(document.querySelector('.sidebar-nav [aria-current="page"]')?.textContent).toContain(
			zh['nav.posts']
		);
	});

	it('renders the platform post editor with platform scope and a single top-bar save action', async () => {
		renderAt('/content/posts/new');
		await screen.findByLabelText(zh['posts.fieldTitle']);
		await waitFor(() =>
			expect(getPostTaxonomy).toHaveBeenCalledWith({ type: 'platform' }, expect.anything())
		);
		expect(document.querySelectorAll('.topbar button').length).toBeGreaterThan(0);
		expect(
			screen.getAllByRole('button', {
				name: (name) => name.replace(/\s/g, '') === zh['common.save']
			})
		).toHaveLength(1);
	});

	it('opens the platform media workspace in the real shell', async () => {
		renderAt('/content/posts/media');
		await waitFor(() =>
			expect(listPostMedia).toHaveBeenCalledWith({ type: 'platform' }, expect.anything())
		);
		expect(screen.getByRole('button', { name: zh['media.importFolder'] })).toBeDefined();
		expect(document.querySelector('.sidebar-nav [aria-current="page"]')?.textContent).toContain(
			zh['nav.posts']
		);
	});

	it('opens shared site posts as read-only in the real editor', async () => {
		const fallback = apiRequest.getMockImplementation()!;
		apiRequest.mockImplementation(async (method: string, path: string, ...rest: unknown[]) => {
			if (path.endsWith('/content-sources'))
				return {
					data: {
						sources: {
							posts: 'platform',
							albums: 'independent',
							footprints: 'independent',
							friends: 'independent'
						},
						revision: 1
					},
					etag: '"sources-1"'
				};
			return fallback(method, path, ...rest);
		});
		renderAt('/sites/abc/posts/tech%2Fhello.md/edit');
		await waitFor(() => {
			const title = screen.getByLabelText(zh['posts.fieldTitle']) as HTMLInputElement;
			expect(title.value).toBe('Loaded article');
			expect(title.disabled).toBe(true);
		});
		expect(
			(
				screen.getByRole('button', {
					name: (name) => name.replace(/\s/g, '') === zh['common.save']
				}) as HTMLButtonElement
			).disabled
		).toBe(true);
		expect(getPost).toHaveBeenLastCalledWith('abc', 'tech/hello.md');
		fireEvent.click(screen.getByRole('link', { name: zh['content.openPlatform'] }));
		await screen.findByText('page-posts');
		const back = await screen.findByRole('link', { name: /ABC Site/ });
		expect(back.getAttribute('href')).toBe('/sites/abc/posts');
		fireEvent.click(back);
		await screen.findByText(zh['content.shared']);
	});

	it('renders the themes catalog from the menu-reachable route', async () => {
		renderAt('/themes');
		await waitFor(() => expect(screen.getByText('page-themes')).toBeDefined());
		await waitFor(() => {
			const selected = document.querySelector('.sidebar-nav [aria-current="page"]');
			expect(selected?.textContent).toContain(zh['nav.themesCatalog']);
		});
	});

	it.each([
		['/sites/abc/posts', 'page-posts', 'nav.posts'],
		['/sites/abc/albums', 'page-albums', 'nav.albums'],
		['/sites/abc/footprints', 'page-footprints', 'nav.footprints'],
		['/sites/abc/settings', 'page-settings', 'nav.settings'],
		['/sites/abc/config', 'page-config', 'nav.settings'],
		['/sites/abc/releases', 'page-releases', 'nav.releases']
	])('deep link %s renders its page with menu selection', async (path, marker, titleKey) => {
		renderAt(path);
		await waitFor(() => expect(screen.getByText(marker)).toBeDefined());
		await waitFor(() => {
			const selected = document.querySelector('.sidebar-nav [aria-current="page"]');
			expect(selected?.textContent).toContain(zh[titleKey as keyof typeof zh]);
		});
	});

	it.each([
		['/theme?candidate=installed&version=27.2.4#options', 'candidate=installed&version=27.2.4&tab=theme', '#options'],
		['/theme?tab=configuration', 'tab=theme', ''],
		['/theme-config', 'tab=theme', ''],
		['/builds?buildId=build-one', 'buildId=build-one&tab=builds', '']
	])('keeps deployment links from %s working', async (oldPath, query, hash) => {
		const { router } = renderAt(`/sites/abc${oldPath}`);
		expect(await screen.findByText('page-releases')).toBeDefined();
		expect(router.state.location).toMatchObject({
			pathname: '/sites/abc/releases',
			search: `?${query}`,
			hash
		});
		expect(document.querySelectorAll('.sidebar-nav a[href="/sites/abc/releases"]')).toHaveLength(1);
		expect(document.querySelector('.sidebar-nav a[aria-current="page"]')?.getAttribute('href')).toBe('/sites/abc/releases');
	});

	it.each([
		['/content/footprints', 'page-footprints'],
		['/sites/abc/albums', 'page-albums'],
		['/sites/abc/friends', 'page-friends']
	])('deep link %s keeps its content scope in the natural workspace flow', async (path, marker) => {
		renderAt(path);
		const page = await screen.findByText(marker);
		const scope = page.closest('#workspace > .page-stack');
		expect(scope).not.toBeNull();
		expect(scope?.classList.contains('page-stack--fill')).toBe(false);
	});

	it('deep link /sites/abc marks the overview in the fixed action region, not the menu', async () => {
		renderAt('/sites/abc');
		await waitFor(() => expect(screen.getByText('page-overview')).toBeDefined());
		await waitFor(() => {
			const active = document.querySelector('.sidebar-actions [aria-current="page"]');
			expect(active?.textContent).toContain(zh['nav.overview']);
			expect(active?.getAttribute('aria-current')).toBe('page');
			expect(active?.querySelector('[data-icon="layoutDashboard"]')).not.toBeNull();
			expect(document.querySelector('.sidebar-location [data-icon="globe"]')).not.toBeNull();
		});
		expect(document.querySelector('.sidebar-nav [aria-current="page"]')).toBeNull();
	});

	it('heads the menu with the site name in site scope', async () => {
		renderAt('/sites/abc/posts');
		await waitFor(() => expect(screen.getByText('page-posts')).toBeDefined());
		const location = document.querySelector('.sidebar-location');
		expect(location?.textContent).toBe('ABC Site');
		expect(location?.getAttribute('title')).toBe('ABC Site');
		// The name sits between the brand and the fixed actions.
		const brand = document.querySelector('.sidebar-brand')!;
		expect(
			brand.compareDocumentPosition(location!) & Node.DOCUMENT_POSITION_FOLLOWING
		).not.toBe(0);
	});

	it('renders a not-found state for an unknown site instead of bouncing', async () => {
		const { ApiError } = await import('../../../frontend/src/lib/api/client');
		const notFound = new ApiError(404, 'not_found', '', null);
		getSite.mockRejectedValue(notFound);
		renderAt('/sites/ghost/posts');
		await waitFor(() => expect(screen.getByText(zh['site.boundary.notFoundTitle'])).toBeDefined());
		expect(screen.queryByText('page-sites')).toBeNull();
	});
});

describe('sidebar shell', () => {
	beforeEach(() => authenticated());

	it.each([
		['/users', 'page-users', 'nav.users'],
		['/integrations?tab=ai', 'page-integrations', 'nav.integrations'],
		['/logs', 'page-logs', 'nav.logs']
	])('allows administrators at %s', async (path, marker, title) => {
		renderAt(path);
		expect(await screen.findByText(marker)).toBeDefined();
		expect(document.querySelector('.sidebar-nav [aria-current="page"]')?.textContent).toContain(
			zh[title as keyof typeof zh]
		);
	});

	it.each(['/users', '/integrations?tab=ai', '/updates', '/logs', '/server', '/server?tab=images', '/caddy'])(
		'blocks a member deep link to %s and hides management menus',
		async (path) => {
			mockSession = { ...mockSession, user: { ...alice, platformRole: 'member' } };
			renderAt(path);
			expect(await screen.findByText(zh['error.forbidden'])).toBeDefined();
			expect(screen.queryByText('page-users')).toBeNull();
			expect(screen.queryByText('page-logs')).toBeNull();
			expect(screen.queryByRole('link', { name: zh['nav.users'] })).toBeNull();
			expect(screen.queryByRole('link', { name: zh['nav.logs'] })).toBeNull();
			expect(screen.queryByRole('link', { name: zh['nav.integrations'] })).toBeNull();
			expect(screen.queryByRole('link', { name: zh['nav.appearance'] })).toBeNull();
		}
	);

	it('returns from a denied route inside the existing shell and focuses the workspace', async () => {
		mockSession = { ...mockSession, user: { ...alice, platformRole: 'member' } };
		renderAt('/users');
		await screen.findByText(zh['error.forbidden']);
		const workspace = screen.getByRole('main');
		const home = within(workspace).getByRole('link', { name: zh['nav.platformHome'] });
		home.focus();
		fireEvent.click(home);
		await screen.findByText('page-sites');
		expect(screen.getByRole('main')).toBe(workspace);
		expect(document.activeElement).toBe(workspace);
	});

	it('renders the favicon brand, the platform menu, and the fixed home action', async () => {
		renderAt('/sites');
		await waitFor(() => expect(screen.getByText('page-sites')).toBeDefined());
		expect(document.querySelector('.sidebar-brand img[src="/favicon.svg"]')).not.toBeNull();
		// The platform scope shows no scope card and no site counts.
		expect(document.querySelector('.sidebar-location')).toBeNull();
		expect(screen.queryByText(zh['nav.sites'])).toBeNull();
		expect(screen.getByRole('link', { name: zh['nav.themesCatalog'] }).querySelector('[data-icon="palette"]')).not.toBeNull();
		expect(screen.getByRole('link', { name: zh['nav.integrations'] }).querySelector('[data-icon="monitor"]')).not.toBeNull();
		const home = screen.getByText(zh['nav.platformHome']).closest('a');
		expect(home).not.toBeNull();
		expect(home?.getAttribute('aria-current')).toBe('page');
		const sidebar = document.querySelector('.app-sider')!;
		const actions = sidebar.querySelector('.sidebar-actions')!;
		expect(
			actions.compareDocumentPosition(sidebar.querySelector('nav')!) &
				Node.DOCUMENT_POSITION_FOLLOWING
		).not.toBe(0);
		expect(sidebar.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
		expect(screen.queryByText(zh['nav.overview'])).toBeNull();
	});

	it('keeps the site menu free of platform entries and puts overview in the actions', async () => {
		renderAt('/sites/abc/releases?tab=builds');
		await waitFor(() => expect(screen.getByText('page-releases')).toBeDefined());
		expect(screen.getByText(zh['nav.group.content'])).toBeDefined();
		expect(screen.queryByText(zh['nav.sites'])).toBeNull();
		expect(screen.queryByText(zh['nav.themesCatalog'])).toBeNull();
		expect(document.querySelector('.sidebar-nav [aria-current="page"]')?.textContent).toContain(
			zh['nav.releases']
		);
		const overview = screen.getByText(zh['nav.overview']).closest('a');
		expect(overview?.getAttribute('aria-current')).toBeNull();
		const home = screen.getByText(zh['nav.returnPlatform']).closest('a');
		expect(home?.getAttribute('aria-current')).toBeNull();
	});

	it('mounts /account from the navigation metadata but keeps it out of the menus', async () => {
		renderAt('/account');
		await waitFor(() => expect(screen.getByText('page-account')).toBeDefined());
		// The account page never mixes into either menu.
		expect(screen.queryByText(zh['nav.account'])).toBeNull();
	});

	it('navigates home from the fixed action region', async () => {
		renderAt('/themes');
		await waitFor(() => expect(screen.getByText('page-themes')).toBeDefined());
		await act(async () => {
			fireEvent.click(screen.getByText(zh['nav.platformHome']).closest('a')!);
		});
		await waitFor(() => expect(screen.getByText('page-sites')).toBeDefined());
	});

	it('updates the page locale without remounting its draft', async () => {
		renderAt('/sites');
		const input = (await screen.findByRole('textbox', { name: 'draft-value' })) as HTMLInputElement;
		fireEvent.change(input, { target: { value: 'unsaved' } });
		fireEvent.click(screen.getByRole('button', { name: 'alice' }));
		fireEvent.click(await screen.findByRole('menuitem', { name: zh['app.localeSwitch'] }));
		await waitFor(() => expect(screen.getByText('Save')).toBeDefined());
		expect((screen.getByRole('textbox', { name: 'draft-value' }) as HTMLInputElement).value).toBe(
			'unsaved'
		);
		expect(document.title).toBe('Fuyao Manager - Sites');
	});
});

describe('site kind workspaces', () => {
	beforeEach(() => authenticated());
	it('does not guess a theme menu for an unknown type while the catalogue is loading', async () => {
		mockSiteListState = { status: 'loading', sites: [], errorKey: null };
		getSite.mockResolvedValue({ ...siteAbc, kind: 'static' });
		renderAt('/sites/abc/posts');
		expect(await screen.findByText(zh['caddy.unsupportedPage'])).toBeDefined();
		expect(document.querySelector('.app-sider nav')?.textContent).not.toContain(zh['nav.posts']);
	});
	it('offers theme selection and content sources for an adopted static site before a theme is selected', async () => {
		const site: Site = {
			...siteAbc,
			kind: 'static',
			managementMode: 'platform',
			workspace: {
				themeEnabled: false,
				themeSelectable: true,
				buildable: false,
				deployable: false,
				hasCaddy: true
			}
		};
		mockSiteListState = { status: 'ready', sites: [site], errorKey: null };
		getSite.mockResolvedValue(site);
		renderAt('/sites/abc/theme');
		expect(await screen.findByText('page-releases')).toBeDefined();
		const menu = document.querySelector('.app-sider nav')!;
		expect(menu.textContent).toContain(zh['nav.releases']);
		expect(menu.textContent).toContain(zh['nav.contentSources']);
		expect(menu.textContent).toContain(zh['nav.caddy']);
		expect(menu.textContent).not.toContain(zh['nav.themeConfiguration']);
		expect(menu.textContent).not.toContain(zh['nav.themeSelection']);
		expect(menu.textContent).not.toContain(zh['nav.builds']);
	});
	it('uses declared theme workspace capabilities while retaining the static source identity', async () => {
		const site: Site = {
			...siteAbc,
			kind: 'static',
			managementMode: 'platform',
			workspace: {
				themeEnabled: true,
				themeSelectable: true,
				buildable: true,
				deployable: false,
				hasCaddy: true
			}
		};
		mockSiteListState = { status: 'ready', sites: [site], errorKey: null };
		getSite.mockResolvedValue(site);
		renderAt('/sites/abc/builds');
		expect(await screen.findByText('page-releases')).toBeDefined();
		const menu = document.querySelector('.app-sider nav')!;
		expect(menu.textContent).not.toContain(zh['nav.themeSelection']);
		expect(menu.textContent).not.toContain(zh['nav.themeConfiguration']);
		expect(menu.textContent).not.toContain(zh['nav.builds']);
		expect(menu.textContent).toContain(zh['nav.releases']);
		expect(menu.textContent).toContain(zh['nav.caddy']);
		expect(screen.queryByText(zh['caddy.unsupportedPage'])).toBeNull();
	});
	it.each(['static', 'redirect', 'reverse_proxy', 'unsupported'] as const)(
		'shows the %s configuration without theme-only menu entries',
		async (kind) => {
			const site = { ...siteAbc, kind };
			mockSiteListState = { status: 'ready', sites: [site], errorKey: null };
			getSite.mockResolvedValue(site);
			apiRequest.mockResolvedValue({
				data: {
					siteId: site.siteId,
					kind,
					managementMode: 'caddy',
					capabilities: { convert: false, edit: false, validate: false, deploy: false },
					unavailableReason: 'operator_registration_required',
					present: true,
					syncedAt: site.updatedAt,
					definition: {
						hosts: ['existing.example.com'],
						listen: [':443'],
						root: '/srv/existing-static-site',
						readOnly: true,
						...(kind === 'redirect'
							? { redirect: { location: 'https://destination.example.com{uri}', statusCode: 308 } }
							: {})
					}
				},
				etag: null
			});
			renderAt('/sites/abc/caddy');
			expect(await screen.findByText('/srv/existing-static-site')).toBeDefined();
			const menu = document.querySelector('.app-sider nav')!;
			for (const key of [
				'nav.posts',
				'nav.friends',
				'nav.albums',
				'nav.footprints',
				'nav.theme',
				'nav.builds',
				'nav.releases',
				'nav.config'
			])
				expect(menu.textContent).not.toContain(zh[key as keyof typeof zh]);
			expect(menu.textContent).toContain(zh['nav.caddy']);
			expect(screen.getByText(zh['caddy.operatorRegistration'])).toBeDefined();
			expect(screen.queryByText('page-config')).toBeNull();
			expect(screen.queryByText('page-releases')).toBeNull();
			if (kind === 'redirect')
				expect(
					screen.getByRole('link', { name: zh['caddy.openTarget'] }).getAttribute('href')
				).toBe('https://destination.example.com');
		}
	);
	it.each(['static', 'redirect'] as const)(
		'does not let a %s posts deep link enter a theme editor',
		async (kind) => {
			const site = { ...siteAbc, kind };
			mockSiteListState = { status: 'ready', sites: [site], errorKey: null };
			getSite.mockResolvedValue(site);
			renderAt('/sites/abc/posts');
			expect(await screen.findByText(zh['caddy.unsupportedPage'])).toBeDefined();
			expect(screen.queryByText('page-posts')).toBeNull();
			expect(apiRequest).not.toHaveBeenCalled();
		}
	);
	it('opens the registered Caddy route independently of content kind', async () => {
		apiRequest.mockResolvedValue({
			data: {
				siteId: siteAbc.siteId,
				sourceKey: 'existing-source',
				kind: 'static',
				managementMode: 'platform',
				management: null,
				capabilities: { convert: false, edit: false, validate: false, deploy: false },
				unavailableReason: 'operator_registration_required',
				present: true,
				syncedAt: siteAbc.updatedAt,
				definition: { hosts: ['existing.example.com'], listen: [':443'], root: '/srv/theme-site' }
			},
			etag: '"source"'
		});
		renderAt('/sites/abc/caddy');
		expect(await screen.findByText('/srv/theme-site')).toBeDefined();
		expect(document.querySelector('.app-sider nav')?.textContent).toContain(zh['nav.posts']);
		expect(document.querySelector('.app-sider nav')?.textContent).toContain(zh['nav.caddy']);
		expect(apiRequest).toHaveBeenCalledWith(
			'GET',
			'/api/v1/sites/abc/caddy',
			expect.objectContaining({ signal: expect.anything() })
		);
		expect(screen.queryByText(zh['caddy.unsupportedPage'])).toBeNull();
	});
	it('retries Caddy loading within the real route and top bar', async () => {
		const site = { ...siteAbc, kind: 'static' as const };
		mockSiteListState = { status: 'ready', sites: [site], errorKey: null };
		getSite.mockResolvedValue(site);
		apiRequest.mockRejectedValueOnce(new TypeError('offline')).mockResolvedValueOnce({
			data: {
				siteId: site.siteId,
				sourceKey: 'existing-source',
				kind: 'static',
				managementMode: 'caddy',
				management: null,
				capabilities: { convert: false, edit: false, validate: false, deploy: false },
				unavailableReason: 'operator_registration_required',
				present: true,
				syncedAt: site.updatedAt,
				definition: { hosts: ['existing.example.com'], listen: [':443'], root: '/srv/recovered' }
			},
			etag: '"source"'
		});
		renderAt('/sites/abc/caddy');
		expect(await screen.findByText(zh['error.network'])).toBeDefined();
		fireEvent.click(
			screen.getByRole('button', { name: (name) => name.replace(/\s/g, '') === zh['common.retry'] })
		);
		expect(await screen.findByText('/srv/recovered')).toBeDefined();
		expect(document.title).toBe(`Fuyao Manager - ${zh['nav.caddy']}`);
		expect(document.querySelector('.sidebar-nav [aria-current="page"]')?.textContent).toBe(zh['nav.caddy']);
		expect(document.querySelector('.topbar')?.textContent).toContain(zh['common.refresh']);
	});
});
