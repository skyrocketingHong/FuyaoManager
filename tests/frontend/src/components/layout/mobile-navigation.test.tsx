// @vitest-environment jsdom
import { expect, it, vi, afterAll, beforeEach, afterEach } from 'vitest';
import { act, render, screen, waitFor, cleanup, fireEvent } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import zh from '../../../../../frontend/src/lib/i18n/locales/zh-CN.json';

declare const process: { env: { NODE_ENV: string | undefined } };

const originalNodeEnv = process.env.NODE_ENV;
process.env.NODE_ENV = 'development';
const [{ App: AntApp, ConfigProvider }, { default: App }, { setLocale }] =
	await Promise.all([
		import('antd'),
		import('../../../../../frontend/src/App'),
		import('../../../../../frontend/src/lib/i18n/index')
	]);

const { narrowSidebarViewport, sidebarModeStorageKey } = await import('../../../../../frontend/src/components/layout/sidebarMode');
const { setAppearance } = await import('../../../../../frontend/src/lib/theme/index');

const alice = {
	id: '11111111-1111-1111-1111-111111111111',
	username: 'alice',
	displayName: 'Alice',
	platformRole: 'admin'
};
const siteAbc = {
	kind: 'theme' as 'theme' | 'static' | 'redirect' | 'reverse_proxy' | 'unsupported',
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

vi.mock('../../../../../frontend/src/lib/session/index', () => ({
	subscribeSession: () => () => undefined,
	sessionSnapshot: () => mockSession,
	signInWithCode: vi.fn(),
	signInWithPasskey: vi.fn(),
	bindPasskey: vi.fn(),
	signOut: vi.fn(),
	loadSession: vi.fn()
}));

let mockSiteListState: { status: string; sites: (typeof siteAbc)[]; errorKey: null };
vi.mock('../../../../../frontend/src/lib/sites/site-list', () => ({
	subscribeSiteList: () => () => undefined,
	siteListSnapshot: () => mockSiteListState,
	loadSiteList: vi.fn(),
	upsertSite: vi.fn()
}));

const getSite = vi.fn();
const apiRequest = vi.fn();
vi.mock('../../../../../frontend/src/lib/api/management', () => ({
	getSite: (...args: unknown[]) => getSite(...args)
}));
vi.mock('../../../../../frontend/src/lib/api/client', () => ({
	currentAuthGeneration: () => 0,
	api: (...args: unknown[]) => apiRequest(...args),
	ApiError: class ApiError extends Error {
		constructor(
			public status: number,
			public code: string
		) {
			super(code);
		}
	}
}));

// The sites marker runs the real useUnsavedGuard over a draft input and
// publishes top-bar slot content for the mode and navigation tests.
vi.mock('../../../../../frontend/src/pages/sites/SitesPage', async () => {
	const { useState } = await import('react');
	const { useUnsavedGuard } = await import('../../../../../frontend/src/lib/editing/useUnsavedGuard');
	const { usePageHeader } = await import('manager-ui/forms');
	return {
		default: function SitesMarker() {
			const [draft, setDraft] = useState('initial');
			const dirty = draft !== 'initial';
			useUnsavedGuard(dirty);
			usePageHeader({
				content: <span>marker-slot-content</span>,
				actions: <button type="button">marker-slot-action</button>
			});
			return (
				<div>
					<span>page-sites</span>
					<label>
						{zh['common.save']}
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
vi.mock('../../../../../frontend/src/pages/themes/ThemesCatalogPage', () => ({ default: () => <div>page-themes</div> }));
vi.mock('../../../../../frontend/src/pages/users/UsersPage', () => ({ default: () => <div>page-users</div> }));
vi.mock('../../../../../frontend/src/pages/logs/LogsPage', () => ({ default: () => <div>page-logs</div> }));
vi.mock('../../../../../frontend/src/pages/sites/[siteId]/SiteDetailPage', () => ({ default: () => <div>page-overview</div> }));
// The posts marker carries the real guard too, so the brand link's
// cross-page navigation (site page → platform home) can be blocked.
vi.mock('../../../../../frontend/src/pages/content/posts/PostsPage', async () => {
	const { useState } = await import('react');
	const { useUnsavedGuard } = await import('../../../../../frontend/src/lib/editing/useUnsavedGuard');
	return {
		default: function PostsMarker() {
			const [draft, setDraft] = useState('initial');
			useUnsavedGuard(draft !== 'initial');
			return (
				<div>
					<span>page-posts</span>
					<label>
						{zh['common.save']}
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


// antd inserts a space between two CJK button characters; compare without
// whitespace.
function buttonByName(text: string) {
	return screen.getByRole('button', { name: (name) => name.replace(/\s/g, '') === text });
}

// --- shared fixtures ---------------------------------------------------------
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
	return render(
		<ConfigProvider theme={{ token: { motion: false } }}>
			<AntApp>
				<RouterProvider router={router} />
			</AntApp>
		</ConfigProvider>
	);
}

let viewport: EventTarget & { matches: boolean };

function resizeViewport(narrow: boolean) {
	act(() => {
		viewport.matches = narrow;
		viewport.dispatchEvent(new Event('change'));
	});
}

beforeEach(() => {
	vi.clearAllMocks();
	localStorage.clear();
	const matchMedia = window.matchMedia;
	viewport = Object.assign(new EventTarget(), { matches: true });
	vi.stubGlobal('matchMedia', (query: string) =>
		query === narrowSidebarViewport ? viewport : matchMedia(query)
	);
	authenticated();
	setLocale('zh-CN');
	mockSiteListState = { status: 'ready', sites: [siteAbc], errorKey: null };
	getSite.mockResolvedValue(siteAbc);
	apiRequest.mockImplementation(async (_method: string, path: string) => {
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
	// jsdom's Request rejects AbortSignal values; real pages construct one.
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
	setAppearance({ sidebarHoverExpand: false });
	vi.unstubAllGlobals();
});

afterAll(() => {
	process.env.NODE_ENV = originalNodeEnv;
});

function sidebar() {
	return document.querySelector<HTMLElement>('.app-sider')!;
}

it('forces the narrow rail and restores the saved desktop mode without losing the draft or navigation', async () => {
	localStorage.setItem(sidebarModeStorageKey, 'expanded');
	setAppearance({ sidebarHoverExpand: true });
	renderAt('/sites');
	const input = (await screen.findByRole('textbox', { name: 'draft-value' })) as HTMLInputElement;
	fireEvent.change(input, { target: { value: 'unsaved' } });
	const nav = sidebar().querySelector('nav');
	expect(sidebar().dataset.mode).toBe('icons');
	expect(sidebar().hasAttribute('data-compact')).toBe(true);
	expect(screen.getByRole('button', { name: zh['app.expandSidebar'] }).closest('.topbar-scroll')).toBeNull();
	const hover = new MouseEvent('pointerover', { bubbles: true });
	Object.defineProperty(hover, 'pointerType', { value: 'mouse' });
	fireEvent(sidebar(), hover);
	expect(sidebar().hasAttribute('data-peeking')).toBe(false);
	const toggle = screen.getByRole('button', { name: zh['app.expandSidebar'] });
	fireEvent.click(toggle);
	expect(sidebar().dataset.mode).toBe('expanded');
	expect(toggle.getAttribute('aria-expanded')).toBe('true');
	expect(sidebar().querySelector('nav')).toBe(nav);
	expect(input.closest('[inert]')).not.toBeNull();
	fireEvent.keyDown(toggle, { key: 'Escape' });
	expect(sidebar().dataset.mode).toBe('icons');
	expect(document.activeElement).toBe(toggle);
	expect(input.closest('[inert]')).toBeNull();
	fireEvent.click(toggle);
	fireEvent.click(document.querySelector('.sidebar-backdrop')!);
	expect(toggle.getAttribute('aria-expanded')).toBe('false');
	expect(localStorage.getItem(sidebarModeStorageKey)).toBe('expanded');

	resizeViewport(false);
	expect(sidebar().dataset.mode).toBe('expanded');
	expect(sidebar().querySelector('nav')).toBe(nav);
	expect(screen.getByRole('button', { name: zh['app.collapseSidebar'] })).toBeDefined();
	expect(screen.getByText('marker-slot-content')).toBeDefined();
	expect(screen.getByText('marker-slot-action')).toBeDefined();
	expect(input.value).toBe('unsaved');

	resizeViewport(true);
	expect(sidebar().dataset.mode).toBe('icons');
	expect(sidebar().querySelector('nav')).toBe(nav);
	expect(screen.getByRole('textbox', { name: 'draft-value' })).toBe(input);
	expect(screen.getByRole('button', { name: zh['app.expandSidebar'] }).closest('.topbar-scroll')).toBeNull();
	expect(localStorage.getItem(sidebarModeStorageKey)).toBe('expanded');
	expect(input.value).toBe('unsaved');
});

it('keeps the site scope link in the scrolling controls on a narrow viewport', async () => {
	renderAt('/sites/abc/posts');
	await screen.findByText('page-posts');
	const scope = screen.getByRole('link', { name: siteAbc.name });
	expect(scope.getAttribute('href')).toBe('/sites/abc');
	expect(scope.closest('.topbar-scroll')).not.toBeNull();
	expect(screen.getByRole('button', { name: zh['app.expandSidebar'] }).closest('.topbar-scroll')).toBeNull();
	expect(localStorage.getItem(sidebarModeStorageKey)).toBeNull();
});

it('keeps one selection surface across groups and breakpoint changes', async () => {
	renderAt('/content/posts');
	await screen.findByText('page-posts');
	const nav = sidebar().querySelector('.sidebar-nav')!;
	const indicator = nav.querySelector('.sidebar-selection');
	const before = nav.querySelector('[aria-current="page"]')!;
	const next = screen.getByRole('link', { name: zh['nav.users'] });

	expect(indicator).not.toBeNull();
	expect(indicator?.getAttribute('aria-hidden')).toBe('true');
	expect(before.closest('.sidebar-group')).not.toBe(next.closest('.sidebar-group'));
	next.focus();
	fireEvent.click(next);
	await screen.findByText('page-users');
	expect(nav.querySelector('[aria-current="page"]')).toBe(next);
	expect(document.activeElement).toBe(next);
	expect(nav.querySelector('.sidebar-selection')).toBe(indicator);
	resizeViewport(false);
	expect(nav.querySelector('.sidebar-selection')).toBe(indicator);
});

it('opens the rail account menu and restores focus on Escape', async () => {
	renderAt('/sites');
	await screen.findByText('page-sites');
	const account = screen.getByRole('button', { name: alice.username });
	fireEvent.click(account);
	const menu = await screen.findByRole('menu');
	expect(account.getAttribute('aria-expanded')).toBe('true');

	fireEvent.keyDown(menu, { key: 'Escape', keyCode: 27 });
	await waitFor(() => expect(account.getAttribute('aria-expanded')).toBe('false'));
	expect(document.activeElement).toBe(account);
	expect(sidebar().dataset.mode).toBe('icons');
});

it.each([
	['/sites', zh['nav.themesCatalog'], 'page-themes'],
	['/sites/abc/posts', zh['nav.returnPlatform'], 'page-sites']
])('keeps draft and navigation mode on cancellation from %s and follows the chosen link after confirmation', async (from, label, next) => {
	renderAt(from);
	const input = (await screen.findByRole('textbox', { name: 'draft-value' })) as HTMLInputElement;
	fireEvent.change(input, { target: { value: 'unsaved' } });
	const link = screen.getByRole('link', { name: label });
	fireEvent.click(link);
	await waitFor(() => expect(document.querySelector('.ant-modal-confirm')).not.toBeNull());
	expect(document.querySelector('.ant-modal')?.contains(document.activeElement)).toBe(true);
	fireEvent.click(buttonByName(zh['draft.leaveCancel']));
	await waitFor(() => expect(document.querySelector('.ant-modal-confirm')).toBeNull());
	expect(input.value).toBe('unsaved');
	expect(input.isConnected).toBe(true);
	expect(sidebar().dataset.mode).toBe('icons');

	fireEvent.click(link);
	await waitFor(() => expect(document.querySelector('.ant-modal-confirm')).not.toBeNull());
	fireEvent.click(buttonByName(zh['draft.leaveConfirm']));
	expect(await screen.findByText(next)).toBeDefined();
	expect(input.isConnected).toBe(false);
	expect(sidebar().dataset.mode).toBe('icons');
}, 15000);

it('keeps modifier-key brand clicks native and ignores a plain click to the current page', async () => {
	renderAt('/sites');
	const input = (await screen.findByRole('textbox', { name: 'draft-value' })) as HTMLInputElement;
	fireEvent.change(input, { target: { value: 'unsaved' } });
	const link = sidebar().querySelector('.sidebar-brand a')!;
	const record = vi.fn((event: MouseEvent) => {
		const preventedByApp = event.defaultPrevented;
		// Observe the application decision before jsdom tries a real tab navigation.
		event.preventDefault();
		return preventedByApp;
	});
	document.body.addEventListener('click', record);
	try {
		fireEvent.click(link, { ctrlKey: true });
		fireEvent.click(link);
	} finally {
		document.body.removeEventListener('click', record);
	}
	expect(record.mock.results.map(({ value }) => value)).toEqual([false, true]);
	expect(screen.queryByText(zh['draft.leaveTitle'])).toBeNull();
	expect(input.value).toBe('unsaved');
});

it('keeps site links and current page visible in the rail and filters admin-only entries for members', async () => {
	mockSession = { ...mockSession, user: { ...alice, platformRole: 'member' } };
	renderAt('/sites/abc/posts');
	expect(await screen.findByText('page-posts')).toBeDefined();
	expect(sidebar().textContent).toContain(zh['nav.group.content']);
	expect(screen.getByRole('link', { name: zh['nav.posts'] }).getAttribute('aria-current')).toBe('page');
	fireEvent.click(screen.getByRole('link', { name: zh['nav.returnPlatform'] }));
	expect(await screen.findByText('page-sites')).toBeDefined();
	expect(screen.queryByRole('link', { name: zh['nav.users'] })).toBeNull();
	expect(screen.queryByRole('link', { name: zh['nav.logs'] })).toBeNull();
	expect(screen.queryByRole('link', { name: zh['nav.server'] })).toBeNull();
	expect(screen.queryByRole('link', { name: zh['nav.caddyApps'] })).toBeNull();
	expect(screen.queryByRole('link', { name: zh['nav.integrations'] })).toBeNull();
	expect(screen.queryByRole('link', { name: zh['nav.appearance'] })).toBeNull();
});

it('plays a navigation icon motion once per activation and returns to rest', async () => {
	renderAt('/content/posts');
	expect(await screen.findByText('page-posts')).toBeDefined();
	const entry = screen.getByRole('link', { name: zh['nav.posts'] });
	const icon = entry.querySelector<SVGSVGElement>('svg[data-icon="posts"]')!;
	const label = entry.querySelector('.sidebar-row-label')!;
	expect(icon.getAttribute('viewBox')).toBe('0 0 24 24');
	expect(icon.getAttribute('focusable')).toBe('false');
	// The Kubai Line engine moves the icon's layers. The shell's other frame
	// work shares the queue, so the layers are watched, not the queue itself.
	// A layer moves when a stroke is being drawn or its transform is not an
	// identity about some origin.
	const moving = () => [...icon.querySelectorAll('[data-l]')].some((layer) => {
		if (layer.hasAttribute('stroke-dasharray')) return true;
		const transform = layer.getAttribute('transform');
		if (transform === null) return false;
		const match = /^translate\(([-\d.]+) ([-\d.]+)\) rotate\(([-\d.]+)\) scale\(([-\d.]+) ([-\d.]+)\) translate\(([-\d.]+) ([-\d.]+)\)$/.exec(transform);
		if (!match) return true;
		const [x, y, r, sx, sy, x2, y2] = match.slice(1).map(Number);
		return x + x2 !== 0 || y + y2 !== 0 || r !== 0 || sx !== 1 || sy !== 1;
	});
expect(moving()).toBe(false);
	fireEvent.click(label);
	await waitFor(() => expect(moving()).toBe(true));
	await waitFor(() => expect(moving()).toBe(false), { timeout: 3000 });
	expect(screen.getByText('page-posts').closest('#workspace')).not.toBeNull();
});

it('keeps navigation icons still under reduced motion', async () => {
	// The engine reads the preference when the icon mounts.
	const matchMedia = window.matchMedia;
	vi.stubGlobal('matchMedia', (query: string) => query === '(prefers-reduced-motion: reduce)'
		? { ...matchMedia(query), matches: true }
		: matchMedia(query));
	renderAt('/content/posts');
	expect(await screen.findByText('page-posts')).toBeDefined();
	const entry = screen.getByRole('link', { name: zh['nav.posts'] });
	const icon = entry.querySelector<SVGSVGElement>('svg[data-icon="posts"]')!;
	fireEvent.click(entry.querySelector('.sidebar-row-label')!);
	await new Promise((resolve) => setTimeout(resolve, 120));
	expect([...icon.querySelectorAll('[data-l]')].every((layer) => !layer.hasAttribute('transform'))).toBe(true);
});
