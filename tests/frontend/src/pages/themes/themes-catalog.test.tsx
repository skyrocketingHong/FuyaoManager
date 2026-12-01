/**
 * ThemesCatalogPage tests: a genuinely empty catalog (with the CLI
 * registration hint) and a load failure are distinct states — a failure is
 * never disguised as an empty directory.
 */
// @vitest-environment jsdom
import { describe, expect, it, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup, fireEvent, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { App as AntApp, ConfigProvider } from 'antd';
import zh from '../../../../../frontend/src/lib/i18n/locales/zh-CN.json';

const listThemes = vi.fn();
const readThemeSources = vi.fn();
const checkThemeSource = vi.fn();
const installThemeSource = vi.fn();
vi.mock('../../../../../frontend/src/lib/api/themeSources', () => ({
	readThemeSources: (...args: unknown[]) => readThemeSources(...args),
	checkThemeSource: (...args: unknown[]) => checkThemeSource(...args),
	installThemeSource: (...args: unknown[]) => installThemeSource(...args)
}));
vi.mock('../../../../../frontend/src/lib/api/management', () => ({
	listThemes: (...args: unknown[]) => listThemes(...args)
}));

const mockSession = {
	status: 'authenticated',
	user: { id: 'u1', username: 'alice', displayName: 'Alice', platformRole: 'member' },
	platformInitialized: true,
	passkeyBound: true,
	passkeyAvailable: true
};
vi.mock('../../../../../frontend/src/lib/session/index', () => ({
	subscribeSession: () => () => undefined,
	sessionSnapshot: () => mockSession
}));

import ThemesCatalogPage from '../../../../../frontend/src/pages/themes/ThemesCatalogPage';
import { PageHeaderProvider, usePageHeaderContent } from '../../../../../frontend/src/components/PageHeader';
import { setLocale } from '../../../../../frontend/src/lib/i18n/index';
import { ApiError } from '../../../../../frontend/src/lib/api/client';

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
	mockSession.user.platformRole = 'member';
});

afterEach(cleanup);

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
		<ConfigProvider>
			<AntApp><RouterProvider router={router} /></AntApp>
		</ConfigProvider>
	);
}

describe('ThemesCatalogPage', () => {
	it('shows the real empty state with the CLI registration hint', async () => {
		listThemes.mockResolvedValue([]);
		mountPage();
		await waitFor(() => {
			expect(screen.getByText(zh['themes.emptyCatalog'])).toBeDefined();
		});
		expect(screen.queryByRole('button', { name: zh['themes.registerHintShort'] })).toBeNull();
	});

	it('puts the administrator registration help in the page actions without a table heading', async () => {
		mockSession.user.platformRole = 'admin';
		listThemes.mockResolvedValue([]);
		const { container } = mountPage('', true);
		await screen.findByText(zh['themes.emptyCatalog']);
		const actions = within(screen.getByTestId('theme-header-actions'));
		const help = actions.getByRole('button', { name: zh['themes.registerHintShort'] });
		expect(container.querySelector('.table-panel-content > .panel-heading')).toBeNull();
		fireEvent.click(help);
		expect((await screen.findByRole('tooltip')).textContent).toContain(zh['themes.registerHint']);
	});

	it('shows the failure state, not the empty directory', async () => {
		listThemes.mockRejectedValue(new ApiError(500, 'internal_error', 'boom', null));
		mountPage();
		await waitFor(() => {
			expect(screen.getByText(zh['error.generic'])).toBeDefined();
		});
		expect(screen.queryByText(zh['themes.emptyCatalog'])).toBeNull();
	});

	it('renders the full theme fields when the catalog has entries', async () => {
		listThemes.mockResolvedValue([
			{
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
			}
		]);
		mountPage();
		await screen.findByText('Fuyao Homepage');
		expect(screen.getByText('fuyao-homepage')).toBeDefined();
		expect(screen.getByText('27.2.0')).toBeDefined();
		expect(screen.getByText('blog')).toBeDefined();
		expect(screen.getByText('albums')).toBeDefined();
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
		listThemes.mockRejectedValueOnce(new ApiError(500, 'internal_error', 'boom', null));
		mountPage();
		await waitFor(() => {
			expect(screen.getByText(zh['error.generic'])).toBeDefined();
		});
		listThemes.mockResolvedValue([]);
		// antd may insert a space between the two CJK characters of 重试.
		const retry = screen.getAllByRole('button').find(
			(b) => (b.textContent ?? '').replace(/\s/g, '') === zh['common.retry']
		);
		(retry as HTMLButtonElement).click();
		await waitFor(() => {
			expect(screen.getByText(zh['themes.emptyCatalog'])).toBeDefined();
		});
	});
});

it('checks and installs the exact GitHub candidate from a direct link', async () => {
	mockSession.user.platformRole = 'admin';
	setLocale('en-US');
	const source = { id: 'fuyao-homepage', url: 'https://github.com/skyrocketingHong/FuyaoHomepage', branch: 'main', path: 'site' };
	const commit = 'c'.repeat(40);
	listThemes.mockResolvedValue([]);
	readThemeSources.mockResolvedValueOnce([source]).mockResolvedValue([{ ...source, task: { commit, version: '27.2.1', state: 'installed' } }]);
	checkThemeSource.mockResolvedValue({ commit, version: '27.2.1', manifestDigest: 'd'.repeat(64), state: 'available' });
	installThemeSource.mockResolvedValue({ commit, version: '27.2.1', state: 'installing' });
	mountPage('?tab=github');
	fireEvent.click(await screen.findByRole('button', { name: 'Check updates' }));
	fireEvent.click(await screen.findByRole('button', { name: 'Download and install' }));
	const dialog = await screen.findByRole('dialog', { name: 'Install theme 27.2.1?' });
	expect(installThemeSource).not.toHaveBeenCalled();
	fireEvent.click(within(dialog).getByRole('button', { name: 'Download and install' }));
	expect(await screen.findByText('Installed')).toBeDefined();
	expect(installThemeSource).toHaveBeenCalledExactlyOnceWith(source.id, commit);
});
