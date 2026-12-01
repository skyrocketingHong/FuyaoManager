// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { App as AntApp, ConfigProvider } from 'antd';
import ThemePage from '../../../../../../../frontend/src/pages/sites/[siteId]/theme/ThemePage';
import { PageHeaderProvider, usePageHeaderContent } from '../../../../../../../frontend/src/components/PageHeader';
import { setLocale } from '../../../../../../../frontend/src/lib/i18n/index';
import { ApiError } from '../../../../../../../frontend/src/lib/api/client';
import * as service from '../../../../../../../frontend/src/lib/api/management';
import { loadSiteList } from '../../../../../../../frontend/src/lib/sites/site-list';
import en from '../../../../../../../frontend/src/lib/i18n/locales/en-US.json';

vi.mock('../../../../../../../frontend/src/lib/api/management', async (original) => ({
	...(await original<typeof service>()),
	getSite: vi.fn(),
	listThemes: vi.fn(),
	getSiteTheme: vi.fn(),
	putSiteTheme: vi.fn(),
	createBuild: vi.fn()
}));
vi.mock('../../../../../../../frontend/src/lib/sites/site-list', () => ({
	loadSiteList: vi.fn().mockResolvedValue(undefined)
}));
const theme: service.Theme = {
	id: 'theme-row',
	themeId: 'theme',
	version: '1.0.0',
	name: 'Test theme',
	adapter: 'node22-sveltekit-static',
	inputProtocol: 'fuyao.theme.build-input/v1',
	manifestDigest: 'digest',
	capabilities: ['blog'],
	outputs: { spaFallback: null, requiredArtifacts: [], urlConventions: [] },
	configSchema: {
		type: 'object',
		properties: { heading: { type: 'string', title: 'Heading' } }
	} as unknown as service.Theme['configSchema'],
	registeredAt: '2026-01-01T00:00:00Z',
	updatedAt: '2026-01-01T00:00:00Z'
};
const site = { siteId: 'site', role: 'owner', kind: 'static' } as service.Site;
function selection(
	selected: boolean,
	config: Record<string, unknown> = {}
): service.SiteThemeSelection {
	return {
		siteId: 'site',
		selected,
		theme: selected ? { themeId: 'theme', version: '1.0.0', manifestDigest: 'digest' } : null,
		themeConfig: selected ? (config as Record<string, never>) : null,
		revision: selected ? 1 : 0,
		updatedAt: '2026-01-01T00:00:00Z'
	};
}
function Header() {
	const header = usePageHeaderContent();
	return (
		<div>
			{header?.content}
			{header?.actions}
		</div>
	);
}
function mount(view: 'selection' | 'configuration', search = '') {
	const router = createMemoryRouter(
		[
			{
				path: '/sites/:siteId/*',
				element: (
					<ConfigProvider theme={{ token: { motion: false } }}>
						<AntApp>
							<PageHeaderProvider scope={view}>
								<Header />
								<ThemePage view={view} />
							</PageHeaderProvider>
						</AntApp>
					</ConfigProvider>
				),
				errorElement: <div>route-crash</div>
			}
		],
		{ initialEntries: [`/sites/site/${view === 'selection' ? 'theme' : 'theme-config'}${search}`] }
	);
	render(<RouterProvider router={router} />);
	return router;
}
beforeEach(() => {
	vi.stubEnv('NODE_ENV', 'development');
	vi.clearAllMocks();
	localStorage.clear();
	setLocale('en-US');
	vi.mocked(service.getSite).mockResolvedValue(site);
	vi.mocked(service.listThemes).mockResolvedValue([theme]);
});
afterEach(() => {
	cleanup();
	vi.unstubAllEnvs();
});

it('retries an unsuccessful selection read without claiming that the site has no theme', async () => {
	vi.mocked(service.getSiteTheme).mockResolvedValue({ selection: selection(true), etag: '"theme-1"' })
		.mockRejectedValueOnce(new TypeError('offline'));
	mount('selection');
	const retry = await screen.findByRole('button', { name: 'Retry' });
	expect(screen.queryByText(en['themes.unselected'])).toBeNull();
	expect(screen.queryByRole('radio', { name: /Test theme/ })).toBeNull();
	fireEvent.click(retry);
	expect(await screen.findByRole('radio', { name: /Test theme/ })).toBeDefined();
});

it('selects a theme without presenting its parameter editor and refreshes workspace capabilities', async () => {
	vi.mocked(service.getSiteTheme).mockResolvedValue({
		selection: selection(false),
		etag: '"theme-0"'
	});
	vi.mocked(service.putSiteTheme).mockResolvedValue({
		selection: selection(true),
		etag: '"theme-1"'
	});
	mount('selection');
	fireEvent.click(await screen.findByRole('radio', { name: /Test theme/ }));
	expect(screen.queryByRole('textbox', { name: 'Heading' })).toBeNull();
	expect(screen.queryByRole('textbox', { name: 'Theme config JSON' })).toBeNull();
	fireEvent.click(screen.getByRole('button', { name: 'Save selection' }));
	await waitFor(() =>
		expect(service.putSiteTheme).toHaveBeenCalledExactlyOnceWith(
			'site',
			{ themeId: 'theme', version: '1.0.0', themeConfig: {} },
			'"theme-0"'
		)
	);
	await waitFor(() => expect(loadSiteList).toHaveBeenCalledWith(true));
	expect(screen.queryByText('route-crash')).toBeNull();
});

it('edits schema parameters without changing the selected theme or dropping undeclared JSON keys', async () => {
	vi.mocked(service.getSiteTheme).mockResolvedValue({
		selection: selection(true, { heading: 'Original', extra: 7 }),
		etag: '"theme-1"'
	});
	vi.mocked(service.putSiteTheme).mockResolvedValue({
		selection: selection(true, { heading: 'Updated', extra: 7 }),
		etag: '"theme-2"'
	});
	mount('configuration');
	fireEvent.change(await screen.findByRole('textbox', { name: 'Heading' }), {
		target: { value: 'Updated' }
	});
	expect(screen.queryByRole('radio', { name: /Test theme/ })).toBeNull();
	fireEvent.click(screen.getByRole('button', { name: 'Save configuration' }));
	await waitFor(() =>
		expect(service.putSiteTheme).toHaveBeenCalledExactlyOnceWith(
			'site',
			{ themeId: 'theme', version: '1.0.0', themeConfig: { heading: 'Updated', extra: 7 } },
			'"theme-1"'
		)
	);
	expect((screen.getByRole('textbox', { name: 'Heading' }) as HTMLInputElement).value).toBe(
		'Updated'
	);
});

it('loads the exact catalog candidate into the unsaved selection and writes only on save', async () => {
	vi.mocked(service.getSite).mockResolvedValue({ ...site, workspace: {
		themeSelectable: true, themeEnabled: false, deployable: false, buildable: false, hasCaddy: true
	} });
	vi.mocked(service.getSiteTheme).mockResolvedValue({ selection: selection(false), etag: '"theme-0"' });
	vi.mocked(service.putSiteTheme).mockResolvedValue({ selection: selection(true), etag: '"theme-1"' });
	const router = mount('selection', '?candidate=theme-row&version=1.0.0');
	const radio = await screen.findByRole('radio', { name: /Test theme/ });
	expect((radio as HTMLInputElement).checked).toBe(true);
	expect(screen.getByText('Unsaved')).toBeTruthy();
	expect(screen.getByText('None')).toBeTruthy();
	expect(service.putSiteTheme).not.toHaveBeenCalled();
	fireEvent.click(screen.getByRole('button', { name: 'Save selection' }));
	await waitFor(() => expect(service.putSiteTheme).toHaveBeenCalledExactlyOnceWith(
		'site', { themeId: 'theme', version: '1.0.0', themeConfig: {} }, '"theme-0"'
	));
	await waitFor(() => expect(router.state.location.search).toBe(''));
});
it('rejects a stale candidate version without selecting an equivalent row', async () => {
	vi.mocked(service.getSite).mockResolvedValue({ ...site, workspace: {
		themeSelectable: true, themeEnabled: true, deployable: false, buildable: false, hasCaddy: true
	} });
	vi.mocked(service.getSiteTheme).mockResolvedValue({ selection: selection(false), etag: '"theme-0"' });
	mount('selection', '?candidate=theme-row&version=1.1.0');
	await screen.findByText('This theme version is no longer available. Choose another version.');
	expect((screen.getByRole('radio', { name: /Test theme/ }) as HTMLInputElement).checked).toBe(false);
	expect(service.putSiteTheme).not.toHaveBeenCalled();
});

it('reloads the saved selection after a preview conflict and opens the new build', async () => {
	vi.mocked(service.getSiteTheme)
		.mockResolvedValueOnce({ selection: selection(true), etag: '"theme-1"' })
		.mockResolvedValue({ selection: { ...selection(true), revision: 2 }, etag: '"theme-2"' });
	vi.mocked(service.createBuild)
		.mockRejectedValueOnce(new ApiError(412, 'precondition_failed', '', null))
		.mockResolvedValue({ id: 'confirmed-build' } as service.BuildTask);
	const router = mount('selection');
	fireEvent.click(await screen.findByRole('button', { name: 'Build preview' }));
	const sync = await screen.findByRole('button', { name: en['settings.conflictAction'] });
	expect((screen.getByRole('button', { name: 'Build preview' }) as HTMLButtonElement).disabled).toBe(true);
	fireEvent.click(sync);
	await waitFor(() => expect((screen.getByRole('button', { name: 'Build preview' }) as HTMLButtonElement).disabled).toBe(false));
	fireEvent.click(screen.getByRole('button', { name: 'Build preview' }));
	await waitFor(() => {
		expect(router.state.location.pathname).toBe('/sites/site/builds');
		expect(router.state.location.search).toBe('?buildId=confirmed-build');
	});
	expect(service.createBuild).toHaveBeenNthCalledWith(1, 'site', undefined, 1);
	expect(service.createBuild).toHaveBeenNthCalledWith(2, 'site', undefined, 2);
});
