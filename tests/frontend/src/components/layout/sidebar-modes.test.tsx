// @vitest-environment jsdom
import { describe, expect, it, vi, afterAll, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, act, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import zh from '../../../../../frontend/src/lib/i18n/locales/zh-CN.json';
import shellStyles from '../../../../../frontend/src/styles/shell.css?raw';

declare const process: { env: { NODE_ENV: string | undefined } };

const originalNodeEnv = process.env.NODE_ENV;
process.env.NODE_ENV = 'development';
const [{ App: AntApp, ConfigProvider }, { default: App }, { setLocale, t }] =
	await Promise.all([
		import('antd'),
		import('../../../../../frontend/src/App'),
		import('../../../../../frontend/src/lib/i18n/index')
	]);
const { initTheme, setAppearance } = await import('../../../../../frontend/src/lib/theme/index');
const { navItems } = await import('../../../../../frontend/src/lib/navigation/index');
const { sidebarModeStorageKey } = await import('../../../../../frontend/src/components/layout/sidebarMode');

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

// External-store snapshots must keep one reference across calls, or
// useSyncExternalStore re-renders without end.
const sessionState = { status: 'authenticated', user: alice, platformInitialized: true };
const siteListState = { status: 'ready', sites: [siteAbc], errorKey: null };
vi.mock('../../../../../frontend/src/lib/session/index', () => ({
	subscribeSession: () => () => undefined,
	sessionSnapshot: () => sessionState,
	signInWithCode: vi.fn(),
	signInWithPasskey: vi.fn(),
	bindPasskey: vi.fn(),
	signOut: vi.fn(),
	loadSession: vi.fn()
}));
vi.mock('../../../../../frontend/src/lib/sites/site-list', () => ({
	subscribeSiteList: () => () => undefined,
	siteListSnapshot: () => siteListState,
	loadSiteList: vi.fn(),
	upsertSite: vi.fn()
}));
const apiRequest = vi.fn();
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
// Marker doubles keep the suite on the shell, not page internals.
vi.mock('../../../../../frontend/src/pages/sites/SitesPage', () => ({ default: () => <div>page-sites</div> }));
vi.mock('../../../../../frontend/src/pages/content/posts/PostsPage', () => ({ default: () => <div>page-posts</div> }));

let stopTheme: (() => void) | undefined;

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

function shell() {
	return document.querySelector<HTMLElement>('.app-shell');
}
function sider() {
	return document.querySelector<HTMLElement>('.app-sider');
}
function modeButton() {
	return document.querySelector<HTMLButtonElement>('.sidebar-mode-button');
}
function entryTitle(id: string) {
	const item = navItems.find((entry) => entry.id === id);
	if (!item) throw new Error(`unknown navigation item ${id}`);
	return t(item.titleKey);
}
// The first platform menu entry with a group, so the rail shows an icon item
// under a group title.
const platformMenuEntry = navItems.find((item) => item.scope === 'platform' && item.menu !== false);

beforeEach(() => {
	vi.clearAllMocks();
	localStorage.clear();
	setLocale('zh-CN');
	stopTheme = initTheme();
	apiRequest.mockResolvedValue({ data: {}, etag: null });
});

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
	stopTheme?.();
	vi.unstubAllGlobals();
});

afterAll(() => {
	process.env.NODE_ENV = originalNodeEnv;
});

describe('sidebar modes', () => {
	it('captures only the mounted workspace while the sidebar is settled', async () => {
		renderAt('/sites');
		await screen.findByText('page-sites');
		const selector = shellStyles.match(/([^{}]+)\{\s*view-transition-name:\s*workspace\s*;/)?.[1].trim();
		expect(selector).toBeTruthy();
		expect([...document.querySelectorAll(selector!)]).toEqual([document.getElementById('workspace')]);
		sider()?.setAttribute('data-peeking', '');
		expect(document.querySelector(selector!)).toBeNull();
	});

	it('anchors the top blur to the toolbar and the bottom blur beside the scrolling content', async () => {
		renderAt('/sites');
		await screen.findByText('page-sites');
		const topbar = document.querySelector('.topbar');
		const top = document.querySelector(".shell-main .progressive-blur.scroll-edge-blur[data-edge='top']");
		const bottom = document.querySelector(".shell-main .progressive-blur.scroll-edge-blur[data-edge='bottom']");

		const menu = document.querySelector<HTMLElement>('.sidebar-scroll > .sidebar-nav')!;
		expect(menu.parentElement?.querySelectorAll('.progressive-blur.scroll-edge-blur[aria-hidden="true"]')).toHaveLength(2);
		Object.defineProperties(menu, { clientHeight: { value: 120 }, scrollHeight: { value: 340 } });
		fireEvent.scroll(menu);
		expect(menu.hasAttribute('data-scroll-fade-bottom')).toBe(true);
		expect(menu.hasAttribute('data-scroll-fade-top')).toBe(false);
		menu.scrollTop = 110;
		fireEvent.scroll(menu);
		expect(menu.hasAttribute('data-scroll-fade-top')).toBe(true);
		expect(menu.hasAttribute('data-scroll-fade-bottom')).toBe(true);
		menu.scrollTop = 220;
		fireEvent.scroll(menu);
		expect(menu.hasAttribute('data-scroll-fade-bottom')).toBe(false);
		expect(menu.hasAttribute('data-scroll-fade-top')).toBe(true);
		expect(top?.parentElement).toBe(topbar);
		expect(bottom?.previousElementSibling).toBe(document.getElementById('workspace'));
		expect(top?.getAttribute('aria-hidden')).toBe('true');
		expect(bottom?.getAttribute('aria-hidden')).toBe('true');
	});

	it('keeps the navigation tree, account and focused toggle through repeated explicit changes', async () => {
		renderAt('/sites');
		await screen.findByText('page-sites');
		expect(shell()?.dataset.sidebar).toBe('expanded');
		const sidebar = sider()!;
		const toggle = screen.getByRole('button', { name: zh['app.collapseSidebar'] });
		const entry = screen.getByRole('link', { name: entryTitle(platformMenuEntry!.id) });
		const footer = sidebar.querySelector('.sidebar-foot')!;
		const topbar = document.querySelector('.topbar')!;
		const navigation = topbar.querySelector('.topbar-navigation')!;
		const brand = sidebar.querySelector('.sidebar-brand img[src="/favicon.svg"]');
		expect(navigation.firstElementChild).toBe(toggle);
		expect(brand).not.toBeNull();
		expect(document.getElementById(toggle.getAttribute('aria-controls')!)?.contains(entry)).toBe(true);
		const accountButton = screen.getByRole('button', { name: 'alice' });
		expect(accountButton.nextElementSibling).toBe(footer.lastElementChild);
		expect(footer.lastElementChild?.classList.contains('sidebar-version')).toBe(true);
		expect(footer.lastElementChild?.querySelector('.version-capsule[aria-haspopup="dialog"]')).not.toBeNull();
		expect(topbar.querySelector('img[src="/favicon.svg"]')).toBeNull();
		expect(localStorage.getItem(sidebarModeStorageKey)).toBeNull();

		for (let round = 0; round < 2; round++) {
			fireEvent.click(toggle);
			expect(sider()).toBe(sidebar);
			expect(shell()?.dataset.sidebar).toBe('icons');
			expect(sidebar.hasAttribute('data-compact')).toBe(true);
			expect(entry).toBe(screen.getByRole('link', { name: entryTitle(platformMenuEntry!.id) }));
			expect(entry.getAttribute('href')).toBe(platformMenuEntry!.path);
			expect(sidebar.querySelector('.sidebar-group-heading')?.textContent).toBeTruthy();
			expect(toggle).toBe(screen.getByRole('button', { name: zh['app.expandSidebar'] }));
			expect(toggle.getAttribute('aria-expanded')).toBe('false');
			expect(document.activeElement).toBe(toggle);
			expect(localStorage.getItem(sidebarModeStorageKey)).toBe('icons');
			expect(navigation.firstElementChild).toBe(toggle);
			expect(sidebar.querySelector('.sidebar-brand img[src="/favicon.svg"]')).toBe(brand);
			expect(topbar.querySelector('img[src="/favicon.svg"]')).toBeNull();

			fireEvent.click(toggle);
			expect(sidebar.hasAttribute('data-compact')).toBe(false);
			expect(navigation.firstElementChild).toBe(toggle);
			expect(document.activeElement).toBe(toggle);
			expect(localStorage.getItem(sidebarModeStorageKey)).toBe('expanded');
		}
	});

	it('settles the latest explicit toggle before a skipped visual update can run', async () => {
		renderAt('/sites');
		await screen.findByText('page-sites');
		const skipped = vi.fn();
		const start = vi.fn((_options: StartViewTransitionOptions) => ({
			finished: new Promise<void>(() => {}),
			skipTransition: skipped
		}));
		vi.stubGlobal('CSS', { ...globalThis.CSS, supports: () => true });
		Object.defineProperty(document, 'startViewTransition', { configurable: true, value: start });

		try {
			const button = modeButton()!;
			fireEvent.click(button);
			const options = start.mock.lastCall?.[0];
			expect(options?.types).toEqual(['sidebar-mode', 'sidebar-mode-keyboard']);
			expect(localStorage.getItem(sidebarModeStorageKey)).toBe('icons');
			fireEvent.click(button);
			expect(skipped).toHaveBeenCalledOnce();
			await act(async () => { await options?.update?.(); });
			expect(shell()?.dataset.sidebar).toBe('expanded');
			expect(localStorage.getItem(sidebarModeStorageKey)).toBe('expanded');
			expect(document.activeElement).toBe(button);
		} finally {
			Reflect.deleteProperty(document, 'startViewTransition');
		}
	});

	it('loads the legacy hidden preference as an icon rail and defaults unknown values to expanded', async () => {
		localStorage.setItem(sidebarModeStorageKey, 'hidden');
		const first = renderAt('/sites');
		await screen.findByText('page-sites');
		expect(sider()?.dataset.mode).toBe('icons');
		expect(modeButton()).toBe(screen.getByRole('button', { name: zh['app.expandSidebar'] }));
		first.unmount();
		localStorage.setItem(sidebarModeStorageKey, 'not-a-mode');
		renderAt('/sites');
		expect(sider()?.dataset.mode).toBe('expanded');
	});

	it('offers a keyboard-focus tooltip in the rail and closes it on expansion', async () => {
		localStorage.setItem(sidebarModeStorageKey, 'icons');
		renderAt('/sites');
		await screen.findByText('page-sites');
		const title = entryTitle(platformMenuEntry!.id);
		const entry = screen.getByRole('link', { name: title });
		act(() => entry.focus());
		const tooltip = await screen.findByRole('tooltip');
		expect(tooltip.textContent).toBe(title);
		expect(sider()?.dataset.mode).toBe('icons');

		fireEvent.click(modeButton()!);
		await waitFor(() => expect(entry.getAttribute('aria-describedby')).toBeNull());
		expect(sider()?.dataset.mode).toBe('expanded');
	});

	it('keeps hover collapsed by default and shows the optional mouse preview without changing the saved mode', async () => {
		vi.stubGlobal('PointerEvent', MouseEvent);
		function moveMouse(type: 'pointerover' | 'pointerout', target: HTMLElement) {
			const event = new PointerEvent(type, { bubbles: true });
			Object.defineProperty(event, 'pointerType', { value: 'mouse' });
			fireEvent(target, event);
		}
		localStorage.setItem(sidebarModeStorageKey, 'icons');
		renderAt('/sites');
		await screen.findByText('page-sites');
		const rail = sider()!;
		moveMouse('pointerover', rail);
		expect(rail.hasAttribute('data-peeking')).toBe(false);
		moveMouse('pointerout', rail);

		act(() => setAppearance({ sidebarHoverExpand: true }));
		moveMouse('pointerover', rail);
		expect(rail.hasAttribute('data-peeking')).toBe(true);
		expect(rail.hasAttribute('data-compact')).toBe(false);
		expect(shell()?.dataset.sidebar).toBe('icons');
		expect(localStorage.getItem(sidebarModeStorageKey)).toBe('icons');
		fireEvent.keyDown(window, { key: 'Escape' });
		expect(rail.hasAttribute('data-peeking')).toBe(false);
		moveMouse('pointerout', rail);

		moveMouse('pointerover', rail);
		expect(rail.hasAttribute('data-peeking')).toBe(true);
		fireEvent.click(modeButton()!);
		fireEvent.click(modeButton()!);
		expect(rail.dataset.mode).toBe('icons');
		expect(rail.hasAttribute('data-peeking')).toBe(false);
	});
});
