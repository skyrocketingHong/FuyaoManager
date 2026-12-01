/**
 * PageBoundary tests: a page that throws while rendering is reported inside
 * the workspace — the sidebar, the top bar and the session stay mounted and
 * the router's full-screen error page never appears. The page slot retries in
 * place, keeps the failure while the retry throws again, and clears it when
 * navigation moves to another page. The users page marker throws on demand.
 * The antd chain is loaded after NODE_ENV is set to development (restored
 * afterwards), matching the other shell suites.
 */
// @vitest-environment jsdom
import { describe, expect, it, vi, afterAll, afterEach, beforeEach } from 'vitest';
import { act, render, screen, cleanup, fireEvent, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import zh from '../../../../frontend/src/lib/i18n/locales/zh-CN.json';

declare const process: { env: { NODE_ENV: string | undefined } };

const originalNodeEnv = process.env.NODE_ENV;
process.env.NODE_ENV = 'development';

// The users page marker throws on demand; the marker below only reads it
// while rendering, after this module's top level has run.
const usersMarker = { fail: false };

const [{ App: AntApp, ConfigProvider }, { default: App }, { setLocale }] = await Promise.all([
	import('antd'),
	import('../../../../frontend/src/App'),
	import('../../../../frontend/src/lib/i18n/index')
]);
const { navItems } = await import('../../../../frontend/src/lib/navigation/index');

const alice = {
	id: '11111111-1111-1111-1111-111111111111',
	username: 'alice',
	displayName: 'Alice',
	platformRole: 'admin'
};
const siteAbc = {
	kind: 'theme' as const,
	siteId: 'abc',
	slug: 'abc',
	visibility: 'private' as const,
	provisionState: 'ready' as const,
	name: 'ABC Site',
	description: '',
	defaultLocale: 'zh-CN',
	role: 'owner' as const,
	settingsRevision: 1,
	createdAt: '2026-01-01T00:00:00Z',
	updatedAt: '2026-01-01T00:00:00Z'
};

// External-store snapshots keep one reference across calls.
const sessionState = { status: 'authenticated', user: alice, platformInitialized: true };
const siteListState = { status: 'ready', sites: [siteAbc], errorKey: null };
vi.mock('../../../../frontend/src/lib/session/index', () => ({
	subscribeSession: () => () => undefined,
	sessionSnapshot: () => sessionState,
	signInWithCode: vi.fn(),
	signInWithPasskey: vi.fn(),
	bindPasskey: vi.fn(),
	signOut: vi.fn(),
	loadSession: vi.fn()
}));
vi.mock('../../../../frontend/src/lib/sites/site-list', () => ({
	subscribeSiteList: () => () => undefined,
	siteListSnapshot: () => siteListState,
	loadSiteList: vi.fn(),
	upsertSite: vi.fn()
}));
// The settings page reads the platform AMap keys; keep that read answered
// instead of going through the stub client, which has no ETag to return.
vi.mock('../../../../frontend/src/lib/api/content', async (original) => ({
	...(await original<typeof import('../../../../frontend/src/lib/api/content')>()),
	getPlatformAMap: async () => ({
		data: { browserKey: '', serviceHost: '', amapSecurityCodeSet: false, digest: 'sha256:none' },
		etag: '"sha256:none"'
	}),
	putPlatformAMap: vi.fn(),
	getPlatformAI: async () => ({
		data: { format: '', baseUrl: '', model: '', apiKeySet: false, digest: 'sha256:none' },
		etag: '"sha256:none"'
	}),
	putPlatformAI: vi.fn()
}));
vi.mock('../../../../frontend/src/lib/api/client', async (original) => ({
	...(await original<typeof import('../../../../frontend/src/lib/api/client')>()),
	currentAuthGeneration: () => 0,
	api: async (method: string, path: string) => {
		if (method === 'GET' && path === '/api/v1/admin/public-page') {
			return { data: { colorScheme: 'system', background: 'aurora' }, etag: '"public-page"' };
		}
		return { data: {}, etag: null };
	}
}));
vi.mock('../../../../frontend/src/pages/users/UsersPage', () => ({
	default: function UsersMarker() {
		if (usersMarker.fail) throw new Error('users page failed to render');
		return <div>page-users</div>;
	}
}));
vi.mock('../../../../frontend/src/pages/themes/ThemesCatalogPage', () => ({ default: () => <div>page-themes</div> }));

function renderAt(path: string) {
	const router = createMemoryRouter([{ path: '*', element: <App /> }], { initialEntries: [path] });
	render(
		<ConfigProvider theme={{ token: { motion: false } }}>
			<AntApp>
				<RouterProvider router={router} />
			</AntApp>
		</ConfigProvider>
	);
	return router;
}

function entryTitle(id: string) {
	const item = navItems.find((entry) => entry.id === id);
	if (!item) throw new Error(`unknown navigation item ${id}`);
	return zh[item.titleKey];
}

// antd inserts a space between two CJK button characters; compare without it.
function buttonByName(text: string) {
	return screen.getByRole('button', { name: (name) => name.replace(/\s/g, '') === text });
}

const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

beforeEach(() => {
	vi.clearAllMocks();
	localStorage.clear();
	setLocale('zh-CN');
	usersMarker.fail = false;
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
	vi.unstubAllGlobals();
});

afterAll(() => {
	consoleError.mockRestore();
	process.env.NODE_ENV = originalNodeEnv;
});

describe('PageBoundary', () => {
	it('keeps the console shell and replaces the workspace and page actions on navigation', async () => {
		const router = renderAt('/account');
		await screen.findByRole('textbox', { name: zh['account.usernameLabel'] });
		const toolbar = document.querySelector<HTMLElement>('.topbar')!;
		const workspace = document.getElementById('workspace')!;
		const topBarActions = within(toolbar);
		const saveName = (name: string) => name.replace(/\s/g, '') === zh['common.save'];
		expect(topBarActions.getByRole('button', { name: saveName })).toBeDefined();
		const shellParts = [
			'.app-shell', '.app-sider', '.sidebar-brand a', '.sidebar-account',
			'.topbar', '.topbar-version', '#workspace'
		].map((selector) => ({ selector, element: document.querySelector(selector) }));
		const expectPersistentShell = () => {
			for (const { selector, element } of shellParts) {
				expect(element, selector).not.toBeNull();
				expect(document.querySelector(selector), selector).toBe(element);
			}
		};

		const appearance = screen.getByRole('link', { name: entryTitle('appearance') });
		fireEvent.click(appearance);
		expect(await within(workspace).findByText(zh['appearance.interface'])).toBeDefined();
		expect(await within(workspace).findByRole('form', { name: zh['settings.publicPage.title'] })).toBeDefined();
		expect(appearance.getAttribute('aria-current')).toBe('page');
		expect(topBarActions.getByRole('button', { name: zh['appearance.reset'] })).toBeDefined();
		expect(topBarActions.queryByRole('button', { name: saveName })).toBeNull();
		expectPersistentShell();

		await act(async () => { await router.navigate(-1); });
		expect(within(workspace).getByRole('textbox', { name: zh['account.usernameLabel'] })).toBeDefined();
		expect(topBarActions.getByRole('button', { name: saveName })).toBeDefined();
		expect(topBarActions.queryByRole('button', { name: zh['appearance.reset'] })).toBeNull();
		expect(appearance.getAttribute('aria-current')).toBeNull();
		expectPersistentShell();

		await act(async () => { await router.navigate(1); });
		expect(within(workspace).getByText(zh['appearance.interface'])).toBeDefined();
		expect(topBarActions.getByRole('button', { name: zh['appearance.reset'] })).toBeDefined();
		expectPersistentShell();
	});

	it('reports a failed page in the workspace and keeps the shell mounted', async () => {
		usersMarker.fail = true;
		renderAt('/users');
		const alert = await screen.findByRole('alert');
		expect(alert.textContent).toContain(zh['app.pageError']);
		// The shell — sidebar, top bar and navigation — stays mounted.
		expect(document.querySelector('.app-shell')).not.toBeNull();
		expect(document.querySelector('.app-sider')).not.toBeNull();
		expect(document.querySelector('.topbar')).not.toBeNull();
		expect(screen.getByRole('link', { name: entryTitle('users') })).toBeDefined();
		// The router's full-screen error page is not used for a page fault.
		expect(document.querySelector('.auth-screen')).toBeNull();
		expect(screen.queryByText('page-users')).toBeNull();
		expect(consoleError).toHaveBeenCalledWith(
			'Page render failed',
			expect.objectContaining({ message: 'users page failed to render' }),
			expect.anything()
		);
	});

	it('retries the failed page in place and keeps the failure while it throws again', async () => {
		usersMarker.fail = true;
		renderAt('/users');
		await screen.findByRole('alert');

		fireEvent.click(buttonByName(zh['common.retry']));
		expect(await screen.findByRole('alert')).toBeDefined();
		expect(screen.queryByText('page-users')).toBeNull();

		usersMarker.fail = false;
		fireEvent.click(buttonByName(zh['common.retry']));
		expect(await screen.findByText('page-users')).toBeDefined();
		expect(screen.queryByRole('alert')).toBeNull();
		// The shell was never replaced during either attempt.
		expect(document.querySelector('.app-shell')).not.toBeNull();
	});

	it('clears the failure when navigation moves to another page', async () => {
		usersMarker.fail = true;
		renderAt('/users');
		await screen.findByRole('alert');

		fireEvent.click(screen.getByRole('link', { name: entryTitle('themes') }));
		expect(await screen.findByText('page-themes')).toBeDefined();
		expect(screen.queryByRole('alert')).toBeNull();

		// Returning to the still failing page reports it again.
		usersMarker.fail = true;
		fireEvent.click(screen.getByRole('link', { name: entryTitle('users') }));
		expect(await screen.findByRole('alert')).toBeDefined();
	});
});
