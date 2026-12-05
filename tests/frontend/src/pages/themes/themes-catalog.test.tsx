/**
 * ThemesCatalogPage tests: a genuinely empty catalog (with the CLI
 * registration hint) and a load failure are distinct states — a failure is
 * never disguised as an empty directory.
 */
// @vitest-environment jsdom
import { describe, expect, it, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import { act, render, screen, waitFor, cleanup, fireEvent, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { App as AntApp, ConfigProvider } from 'antd';
import en from '../../../../../frontend/src/lib/i18n/locales/en-US.json';
import zh from '../../../../../frontend/src/lib/i18n/locales/zh-CN.json';

const listThemeCatalog = vi.fn();
const deleteThemeVersion = vi.fn();
const listSites = vi.fn();
const readThemeSources = vi.fn();
const checkThemeSource = vi.fn();
const installThemeSource = vi.fn();
vi.mock('../../../../../frontend/src/lib/api/themeSources', () => ({
	readThemeSources: (...args: unknown[]) => readThemeSources(...args),
	checkThemeSource: (...args: unknown[]) => checkThemeSource(...args),
	installThemeSource: (...args: unknown[]) => installThemeSource(...args)
}));
vi.mock('../../../../../frontend/src/lib/api/management', async (original) => ({
	...(await original<object>()),
	listSites: (...args: unknown[]) => listSites(...args),
	listThemeCatalog: (...args: unknown[]) => listThemeCatalog(...args),
	deleteThemeVersion: (...args: unknown[]) => deleteThemeVersion(...args)
}));

const initialSession = {
	status: 'authenticated',
	user: { id: 'u1', username: 'alice', displayName: 'Alice', platformRole: 'member' },
	platformInitialized: true,
	passkeyBound: true,
	passkeyAvailable: true
};
let mockSession = initialSession;
const sessionListeners = new Set<() => void>();
vi.mock('../../../../../frontend/src/lib/session/index', () => ({
	subscribeSession: (listener: () => void) => {
		sessionListeners.add(listener);
		return () => sessionListeners.delete(listener);
	},
	sessionSnapshot: () => mockSession,
	loadSession: vi.fn()
}));

import ThemesCatalogPage from '../../../../../frontend/src/pages/themes/ThemesCatalogPage';
import { PageHeaderProvider, usePageHeaderContent } from '../../../../../frontend/src/components/PageHeader';
import { setLocale } from '../../../../../frontend/src/lib/i18n/index';
import { ApiError, bumpAuthGeneration } from '../../../../../frontend/src/lib/api/client';
import { getVisibleButton } from '../../../../fixtures/visible-button';

const theme = {
	id: '5f0e858f-1d2a-4c1b-9c9d-000000000001',
	themeId: 'fuyao-homepage',
	name: 'Fuyao Homepage',
	version: '27.2.0',
	adapter: 'node22-sveltekit-static',
	inputProtocol: 'fuyao.theme.build-input/v1',
	capabilities: ['blog', 'albums'],
	outputs: {
		spaFallback: null,
		urlConventions: ['release.json', 'posts', 'data'],
		requiredArtifacts: ['client']
	},
	configSchema: { type: 'object' },
	manifestDigest: 'a'.repeat(64),
	registeredAt: '2026-11-01T00:00:00Z',
	updatedAt: '2026-11-01T00:00:00Z'
};
const pending = { id: theme.id, themeId: theme.themeId, version: theme.version };
const deleteName = `Delete theme version ${theme.name} ${theme.version}`;
const usageName = `Usage of ${theme.name} ${theme.version}`;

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
	vi.resetAllMocks();
	readThemeSources.mockResolvedValue([]);
	localStorage.clear();
	setLocale('zh-CN');
	mockSession = { ...initialSession, user: { ...initialSession.user } };
});

afterEach(cleanup);
afterEach(() => vi.unstubAllGlobals());

function HeaderActions() {
	return <div data-testid="theme-header-actions">{usePageHeaderContent()?.actions}</div>;
}

function mountPage(search = '', withHeader = false) {
	const page = <ThemesCatalogPage />;
	const element = withHeader ? (
		<PageHeaderProvider scope="themes">
			<HeaderActions />
			{page}
		</PageHeaderProvider>
	) : page;
	const router = createMemoryRouter([{ path: '/themes', element }], {
		initialEntries: [`/themes${search}`]
	});
	return render(
		<ConfigProvider theme={{ token: { motion: false } }}>
			<AntApp><RouterProvider router={router} /></AntApp>
		</ConfigProvider>
	);
}

describe('ThemesCatalogPage', () => {
	it('shows the real empty state for an empty catalog', async () => {
		listThemeCatalog.mockResolvedValue({ themes: [] });
		mountPage();
		await waitFor(() => {
			expect(screen.getByText(zh['themes.emptyCatalog'])).toBeDefined();
		});
		expect(screen.queryByRole('button', { name: zh['themes.registerHintShort'] })).toBeNull();
	});

	it('puts registration help in the page actions and renders both lifecycle sections for administrators', async () => {
		mockSession.user.platformRole = 'admin';
		listThemeCatalog.mockResolvedValue({ themes: [] });
		mountPage('', true);
		await screen.findByText(zh['themes.emptyCatalog']);
		const actions = within(screen.getByTestId('theme-header-actions'));
		const help = actions.getByRole('button', { name: zh['themes.registerHintShort'] });
		expect(screen.getByRole('heading', { name: zh['themes.registeredVersions'] })).toBeDefined();
		expect(screen.getByRole('heading', { name: zh['themeSources.tab'] })).toBeDefined();
		fireEvent.click(help);
		expect((await screen.findByRole('tooltip')).textContent).toContain(zh['themes.registerHint']);
	});

	it('shows the failure state, not the empty directory', async () => {
		listThemeCatalog.mockRejectedValue(new ApiError(500, 'internal_error', 'boom', null));
		mountPage();
		await waitFor(() => {
			expect(screen.getByText(zh['error.generic'])).toBeDefined();
		});
		expect(screen.queryByText(zh['themes.emptyCatalog'])).toBeNull();
	});

	it('renders the full theme fields when the catalog has entries', async () => {
		listThemeCatalog.mockResolvedValue({ themes: [theme], pendingRemovals: [pending] });
		mountPage();
		await screen.findByText('Fuyao Homepage');
		expect(screen.getByText('fuyao-homepage')).toBeDefined();
		expect(screen.getByText('27.2.0')).toBeDefined();
		expect(screen.getByText('blog')).toBeDefined();
		expect(screen.getByText('albums')).toBeDefined();
		expect(screen.queryByRole('button', { name: /^删除主题版本/ })).toBeNull();
		expect(screen.queryByText(zh['themes.pendingRemovals'])).toBeNull();
		fireEvent.click(screen.getByRole('button', { name: 'Expand row' }));
		expect(screen.getByText('node22-sveltekit-static')).toBeDefined();
		expect(screen.getByText(/release\.json, posts, data/)).toBeDefined();
		expect(screen.getByText(/client/)).toBeDefined();
		expect(screen.getByText(zh['themes.schemaDeclared'])).toBeDefined();
		fireEvent.change(screen.getByRole('textbox', { name: zh['themes.searchCatalog'] }), { target: { value: 'other theme' } });
		await screen.findByText(zh['themes.noMatches']);
		const clear = screen.getByRole('button', { name: zh['common.clearFilters'] });
		fireEvent.click(clear);
		await screen.findByText('Fuyao Homepage');
	});

	it('recovers through the retry action', async () => {
		listThemeCatalog.mockRejectedValueOnce(new ApiError(500, 'internal_error', 'boom', null));
		mountPage();
		await waitFor(() => {
			expect(screen.getByText(zh['error.generic'])).toBeDefined();
		});
		listThemeCatalog.mockResolvedValue({ themes: [] });
		// antd may insert a space between the two CJK characters of 重试.
		const retry = screen.getAllByRole('button').find(
			(b) => (b.textContent ?? '').replace(/\s/g, '') === zh['common.retry']
		);
		(retry as HTMLButtonElement).click();
		await waitFor(() => {
			expect(screen.getByText(zh['themes.emptyCatalog'])).toBeDefined();
		});
	});

	it('offers only current editable sites whose workspace accepts themes and carries the exact catalog row', async () => {
		setLocale('en-US');
		listThemeCatalog.mockResolvedValue({ themes: [theme] });
		listSites.mockResolvedValue([
			{ siteId: 'north', name: 'North', role: 'editor', workspace: { themeSelectable: true } },
			{ siteId: 'south', name: 'Read only', role: 'viewer', workspace: { themeSelectable: true } },
			{ siteId: 'proxy', name: 'Proxy', role: 'owner', workspace: { themeSelectable: false } },
			{ siteId: 'legacy', name: 'Unknown', role: 'owner' }
		]);
		const row = await loadThemeRow();
		fireEvent.click(getVisibleButton(row, 'Choose a site'));
		const link = await screen.findByRole('link', { name: 'North' });
		const href = new URL((link as HTMLAnchorElement).href);
		expect(href.pathname).toBe('/sites/north/releases');
		expect(href.searchParams.get('tab')).toBe('theme');
		expect(href.searchParams.get('candidate')).toBe(theme.id);
		expect(href.searchParams.get('version')).toBe(theme.version);
		for (const name of ['Read only', 'Proxy', 'Unknown']) expect(screen.queryByRole('link', { name })).toBeNull();
	});
	it('clears the catalog filter and focuses the actual installed row from the sources section', async () => {
		mockSession.user.platformRole = 'admin';
		setLocale('en-US');
		listThemeCatalog.mockResolvedValue({ themes: [theme] });
		readThemeSources.mockResolvedValue([{ id: theme.themeId, branch: 'main', path: 'site', url: 'https://github.com/example/theme',
			task: { state: 'installed', version: theme.version, commit: 'a'.repeat(40) } }]);
		listSites.mockResolvedValue([{ siteId: 'north', name: 'North', role: 'owner', workspace: { themeSelectable: true } }]);
		mountPage('?tab=github&q=unrelated');
		fireEvent.click(await screen.findByRole('button', { name: en['themes.locateInstalled'] }));
		const row = (await screen.findByText(theme.name)).closest('tr')!;
		const choose = getVisibleButton(row, en['themes.chooseSite']);
		await waitFor(() => expect(document.activeElement).toBe(choose));
		fireEvent.click(choose);
		const link = await screen.findByRole('link', { name: 'North' });
		expect(new URL((link as HTMLAnchorElement).href).searchParams.get('candidate')).toBe(theme.id);
		expect(installThemeSource).not.toHaveBeenCalled();
	}, 15_000);

	it('confirms the exact version and refreshes the catalog after deletion', async () => {
		mockSession.user.platformRole = 'admin';
		setLocale('en-US');
		listThemeCatalog.mockResolvedValueOnce({ themes: [theme] }).mockResolvedValue({ themes: [] });
		deleteThemeVersion.mockResolvedValue(undefined);
		const { container } = mountPage();
		const row = (await screen.findByText(theme.name)).closest('tr')!;
		fireEvent.click(getVisibleButton(row, deleteName));
		const dialog = await screen.findByRole('dialog', { name: `${deleteName}?` });
		expect(dialog.textContent).toContain('platform-managed package');
		expect(dialog.textContent).toContain('Operator-registered source directories are kept.');
		expect(deleteThemeVersion).not.toHaveBeenCalled();
		fireEvent.click(getVisibleButton(dialog, 'Delete'));
		expect(await screen.findByText(en['themes.emptyCatalog'])).toBeDefined();
		expect(container.querySelector('.themes-table')?.textContent).not.toContain(theme.name);
		expect(deleteThemeVersion).toHaveBeenCalledExactlyOnceWith(theme.id);
	});

	it('reports a referenced version and keeps it in the catalog', async () => {
		mockSession.user.platformRole = 'admin';
		setLocale('en-US');
		listThemeCatalog.mockResolvedValue({ themes: [theme] });
		deleteThemeVersion.mockRejectedValue(new ApiError(409, 'theme_in_use', '', null));
		const row = await loadThemeRow();
		fireEvent.click(getVisibleButton(row, deleteName));
		fireEvent.click(getVisibleButton(await screen.findByRole('dialog', { name: `${deleteName}?` }), 'Delete'));
		expect(await screen.findByText(en['themes.inUse'])).toBeDefined();
		expect(screen.getByText(en['themes.inUseCleanup'], { exact: false })).toBeDefined();
		expect(screen.getByRole('link', { name: en['nav.sites'] }).getAttribute('href')).toBe('/sites');
		expect(screen.getByText(theme.name)).toBeDefined();
	});

	it('checks usage without deleting and retries a failed usage request', async () => {
		mockSession.user.platformRole = 'admin';
		setLocale('en-US');
		listThemeCatalog.mockResolvedValue({ themes: [theme] });
		const fetchUsage = vi.fn()
			.mockResolvedValueOnce(new Response(null, { status: 503 }))
			.mockResolvedValueOnce(Response.json({ references: [] }));
		vi.stubGlobal('fetch', fetchUsage);
		const row = await loadThemeRow();
		expect(fetchUsage).not.toHaveBeenCalled();
		const usageButton = getVisibleButton(row, usageName);
		usageButton.focus();
		fireEvent.click(usageButton);
		const drawer = within(await screen.findByRole('dialog', { name: usageName }));
		expect(await drawer.findByText(en['themes.usageReadFailed'])).toBeDefined();
		fireEvent.click(drawer.getByRole('button', { name: en['common.retry'] }));
		expect(await drawer.findByText(en['themes.usageEmpty'])).toBeDefined();
		expect(fetchUsage).toHaveBeenCalledTimes(2);
		for (const [url, options] of fetchUsage.mock.calls) {
			expect(url).toBe(`/api/v1/themes/${theme.id}/usage`);
			expect(options.method).toBe('GET');
		}
		const closeButton = drawer.getByRole('button', { name: 'Close' });
		closeButton.focus();
		fireEvent.click(closeButton);
		await waitFor(() => expect(document.activeElement).toBe(usageButton));
		expect(deleteThemeVersion).not.toHaveBeenCalled();
	});

	it('uses the DELETE conflict body to show actual records and permitted destinations', async () => {
		mockSession.user.platformRole = 'admin';
		setLocale('en-US');
		listThemeCatalog.mockResolvedValue({ themes: [theme] });
		const realManagement = await vi.importActual<typeof import('../../../../../frontend/src/lib/api/management')>(
			'../../../../../frontend/src/lib/api/management'
		);
		deleteThemeVersion.mockImplementation(realManagement.deleteThemeVersion);
		const fetchDeletion = vi.fn().mockResolvedValueOnce(Response.json({
			code: 'theme_in_use',
			references: [
				{ kind: 'site_selection', id: 'north', siteId: 'north', siteName: 'North', canOpen: true },
				{ kind: 'build', id: 'b5', siteId: 'north', siteName: 'North', canOpen: true, status: 'succeeded', artifactState: 'deleted' },
				{ kind: 'release', id: 'r3', siteId: 'north', siteName: 'North', canOpen: true, status: 'live' },
				{ kind: 'media_task', id: 'm4', status: 'running' },
				{ kind: 'site_selection', canOpen: false },
				{ kind: 'unrecognized', id: theme.id }
			]
		}, { status: 409, headers: { 'Content-Type': 'application/problem+json' } }));
		vi.stubGlobal('fetch', fetchDeletion);
		const row = await loadThemeRow();
		fireEvent.click(getVisibleButton(row, deleteName));
		fireEvent.click(getVisibleButton(await screen.findByRole('dialog', { name: `${deleteName}?` }), 'Delete'));
		expect(await screen.findByText(`Theme version ${theme.name} ${theme.version} is still in use`)).toBeDefined();
		expect(screen.getByText(en['themes.usageUnrecognized'])).toBeDefined();
		expect(screen.getByText(en['themes.usagePrivateSite'])).toBeDefined();
		expect(screen.getByText(en['artifacts.deleted'])).toBeDefined();
		expect(screen.getByText(en['releases.status.live'])).toBeDefined();
		expect(screen.getByRole('link', { name: 'North' }).getAttribute('href')).toBe('/sites/north/releases?tab=theme');
		expect(screen.getByRole('link', { name: 'North b5' }).getAttribute('href')).toBe('/sites/north/releases?tab=builds&buildId=b5');
		expect(screen.getByRole('link', { name: 'North r3' }).getAttribute('href')).toBe('/sites/north/releases?tab=releases&releaseId=r3');
		expect(screen.getByRole('link', { name: 'Albums m4' }).getAttribute('href')).toBe('/content/albums');
		expect(fetchDeletion).toHaveBeenCalledExactlyOnceWith(`/api/v1/themes/${theme.id}`, expect.objectContaining({ method: 'DELETE' }));
		expect(screen.getByText(theme.name)).toBeDefined();
	}, 15_000);

	it('shows incomplete cleanup and retries it after a fresh load with an unrelated filter', async () => {
		mockSession.user.platformRole = 'admin';
		setLocale('en-US');
		listThemeCatalog.mockResolvedValueOnce({ themes: [theme] })
			.mockResolvedValue({ themes: [], pendingRemovals: [pending] });
		deleteThemeVersion.mockRejectedValueOnce(new ApiError(500, 'internal_error', '', null));
		const row = await loadThemeRow();
		fireEvent.click(getVisibleButton(row, deleteName));
		fireEvent.click(getVisibleButton(await screen.findByRole('dialog', { name: `${deleteName}?` }), 'Delete'));
		expect(await screen.findByText('Theme version deletion did not finish. Try again.')).toBeDefined();
		await screen.findByText('Theme versions pending deletion');
		cleanup();

		mountPage('?q=unrelated');
		const retry = await screen.findByRole('button', { name: `Retry deletion of ${theme.themeId} ${theme.version}` });
		listThemeCatalog.mockResolvedValue({ themes: [] });
		deleteThemeVersion.mockResolvedValue(undefined);
		fireEvent.click(retry);
		const dialog = await screen.findByRole('dialog', { name: `Delete theme version ${theme.themeId} ${theme.version}?` });
		fireEvent.click(getVisibleButton(dialog, 'Delete'));
		await waitFor(() => expect(screen.queryByText('Theme versions pending deletion')).toBeNull());
		expect(deleteThemeVersion.mock.calls).toEqual([[theme.id], [theme.id]]);
	}, 15_000);

	it('drops a late deletion response when a different session takes over', async () => {
		mockSession.user.platformRole = 'admin';
		setLocale('en-US');
		listThemeCatalog.mockResolvedValue({ themes: [theme] });
		let finish!: () => void;
		deleteThemeVersion.mockReturnValueOnce(new Promise<void>((resolve) => { finish = resolve; }));
		const row = await loadThemeRow();
		fireEvent.click(getVisibleButton(row, deleteName));
		fireEvent.click(getVisibleButton(await screen.findByRole('dialog', { name: `${deleteName}?` }), 'Delete'));
		await waitFor(() => expect(deleteThemeVersion).toHaveBeenCalledExactlyOnceWith(theme.id));
		act(() => {
			mockSession = { ...initialSession, user: { ...initialSession.user, id: 'u2' } };
			bumpAuthGeneration();
			for (const listener of sessionListeners) listener();
		});
		await screen.findByText(theme.name);
		const requests = listThemeCatalog.mock.calls.length;
		await act(async () => { finish(); });
		expect(listThemeCatalog).toHaveBeenCalledTimes(requests);
		expect(screen.queryByText(`Deleted theme version ${theme.name} ${theme.version}.`)).toBeNull();
		expect(screen.queryByRole('button', { name: deleteName })).toBeNull();
	});
});

async function loadThemeRow() {
	mountPage();
	return (await screen.findByText(theme.name)).closest('tr')!;
}

it('checks and installs the exact GitHub candidate and allows reinstall after removal', async () => {
	mockSession.user.platformRole = 'admin';
	setLocale('en-US');
	const source = { id: 'fuyao-homepage', url: 'https://github.com/skyrocketingHong/FuyaoHomepage', branch: 'main', path: 'site' };
	const commit = 'c'.repeat(40);
	const installed = { ...theme, version: '27.2.1' };
	listThemeCatalog.mockResolvedValueOnce({ themes: [] }).mockResolvedValue({ themes: [installed] });
	readThemeSources.mockResolvedValueOnce([source]).mockResolvedValue([{ ...source, task: { commit, version: installed.version, state: 'installed' } }]);
	checkThemeSource.mockResolvedValue({ commit, version: '27.2.1', manifestDigest: 'd'.repeat(64), state: 'available' });
	installThemeSource.mockResolvedValue({ commit, version: '27.2.1', state: 'installing' });
	mountPage();
	fireEvent.click(await screen.findByRole('button', { name: 'Check updates' }));
	fireEvent.click(await screen.findByRole('button', { name: 'Download and install' }));
	const dialog = await screen.findByRole('dialog', { name: 'Install theme 27.2.1?' });
	expect(installThemeSource).not.toHaveBeenCalled();
	fireEvent.click(within(dialog).getByRole('button', { name: 'Download and install' }));
	expect(await screen.findByText('Installed')).toBeDefined();
	await screen.findByRole('button', { name: en['themes.locateInstalled'] });
	expect(installThemeSource).toHaveBeenCalledExactlyOnceWith(source.id, commit);

	const installedDeleteName = `Delete theme version ${installed.name} ${installed.version}`;
	const row = (await screen.findByText(installed.name)).closest('tr')!;
	listThemeCatalog.mockResolvedValue({ themes: [] });
	deleteThemeVersion.mockResolvedValue(undefined);
	fireEvent.click(getVisibleButton(row, installedDeleteName));
	fireEvent.click(getVisibleButton(await screen.findByRole('dialog', { name: `${installedDeleteName}?` }), 'Delete'));
	await screen.findByText(en['themes.emptyCatalog']);
	expect(screen.queryByRole('button', { name: en['themes.locateInstalled'] })).toBeNull();
	fireEvent.click(await screen.findByRole('button', { name: en['themeSources.check'] }));
	await screen.findByRole('button', { name: en['themeSources.install'] });
	expect(deleteThemeVersion).toHaveBeenCalledExactlyOnceWith(installed.id);
}, 15_000);
