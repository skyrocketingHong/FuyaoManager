// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { App as AntApp, ConfigProvider } from 'antd';
import SiteDeploymentPage from '../../../../../../../frontend/src/pages/sites/[siteId]/releases/SiteDeploymentPage';
import SiteBoundary from '../../../../../../../frontend/src/components/layout/SiteBoundary';
import { PageHeaderProvider, usePageHeaderContent } from 'manager-ui/forms';
import { setLocale } from '../../../../../../../frontend/src/lib/i18n/index';
import { ApiError } from '../../../../../../../frontend/src/lib/api/client';
import { deployTheme } from '../../../../../../../frontend/src/lib/api/delivery';
import * as service from '../../../../../../../frontend/src/lib/api/management';
import { loadSiteList } from '../../../../../../../frontend/src/lib/sites/site-list';
import {glassSchema} from '../../../../../../../frontend/src/lib/themes/glass/glassConfig';
import en from '../../../../../../../frontend/src/lib/i18n/locales/en-US.json';

vi.mock('../../../../../../../frontend/src/lib/api/management', async (original) => ({
	...(await original<typeof service>()),
	getSite: vi.fn(),
	listThemes: vi.fn(),
	getSiteTheme: vi.fn(),
	putSiteTheme: vi.fn(),
	createBuild: vi.fn(),
	listBuilds: vi.fn(),
	listReleases: vi.fn(),
	getCurrentRelease: vi.fn()
}));
vi.mock('../../../../../../../frontend/src/lib/sites/site-list', () => ({
	loadSiteList: vi.fn().mockResolvedValue(undefined)
}));
vi.mock('../../../../../../../frontend/src/lib/api/delivery', async (original) => ({
	...(await original<typeof import('../../../../../../../frontend/src/lib/api/delivery')>()),
	deployTheme: vi.fn()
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
const site = {
	siteId: 'site', role: 'owner', kind: 'static',
	workspace: { themeSelectable: true, themeEnabled: true, buildable: true, deployable: false, hasCaddy: true }
} as service.Site;
const task = (id: string, status: service.BuildTask['status']): service.BuildTask => ({
	id, status, siteId: site.siteId, requestedBy: 'owner',
	theme: { themeId: 'theme', version: '1.0.0', manifestDigest: 'digest' },
	themeConfig: {},
	siteSettings: { site: { name: 'Site', description: '', defaultLocale: 'en-US' } },
	siteSettingsRevision: 2, themeSelectionRevision: 1, previewActive: false,
	createdAt: '2026-01-01T00:00:00Z'
});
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
			{header?.leading}
			{header?.content}
			{header?.actions}
		</div>
	);
}
function mount(search = '?tab=theme') {
	const router = createMemoryRouter(
		[
			{
				path: '/sites/:siteId/releases',
				element: (
					<ConfigProvider theme={{ token: { motion: false } }}>
						<AntApp>
							<PageHeaderProvider scope="deployment">
								<Header />
								<SiteBoundary>
									<SiteDeploymentPage />
								</SiteBoundary>
							</PageHeaderProvider>
						</AntApp>
					</ConfigProvider>
				),
				errorElement: <div>route-crash</div>
			}
		],
		{ initialEntries: [`/sites/site/releases${search}`] }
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
	vi.mocked(service.listBuilds).mockResolvedValue([]);
	vi.mocked(service.listReleases).mockResolvedValue([]);
	vi.mocked(service.getCurrentRelease).mockRejectedValue(new ApiError(404, 'no_live_release', '', null));
});
afterEach(() => {
	cleanup();
	vi.unstubAllEnvs();
});

it('retries an unsuccessful selection read without claiming that the site has no theme', async () => {
	vi.mocked(service.getSiteTheme).mockResolvedValue({ selection: selection(true), etag: '"theme-1"' })
		.mockRejectedValueOnce(new TypeError('offline'));
	mount();
	const retry = await screen.findByRole('button', { name: 'Retry' });
	expect(screen.queryByText(en['themes.unselected'])).toBeNull();
	expect(screen.queryByRole('radio', { name: /Test theme/ })).toBeNull();
	fireEvent.click(retry);
	expect(await screen.findByRole('radio', { name: /Test theme/ })).toBeDefined();
});

it('refreshes site capabilities after saving the theme and its parameters together', async () => {
	vi.mocked(service.getSite).mockResolvedValue({ ...site, workspace: {
		themeSelectable: true, themeEnabled: false, deployable: false, buildable: false, hasCaddy: true
	} });
	vi.mocked(service.getSiteTheme).mockResolvedValue({
		selection: selection(false),
		etag: '"theme-0"'
	});
	vi.mocked(service.putSiteTheme).mockImplementationOnce(async () => {
		vi.mocked(service.getSite).mockResolvedValue(site);
		return { selection: selection(true, { heading: 'New theme' }), etag: '"theme-1"' };
	});
	const router = mount('');
	const themeOption = await screen.findByRole('radio', { name: /Test theme/ });
	expect(screen.queryByRole('textbox', { name: 'Heading' })).toBeNull();
	expect(screen.queryByRole('radio', { name: en['delivery.activity'] })).toBeNull();
	fireEvent.click(themeOption);
	fireEvent.change(screen.getByRole('textbox', { name: 'Heading' }), { target: { value: 'New theme' } });
	fireEvent.click(screen.getByRole('button', { name: 'Save selection' }));
	await waitFor(() =>
		expect(service.putSiteTheme).toHaveBeenCalledExactlyOnceWith(
			'site',
			{ themeId: 'theme', version: '1.0.0', themeConfig: { heading: 'New theme' } },
			'"theme-0"'
		)
	);
	await waitFor(() => expect(loadSiteList).toHaveBeenCalledWith(true));
	expect(await screen.findByRole('radio', { name: en['delivery.activity'] })).toBeTruthy();
	expect((screen.getByRole('radio', { name: en['nav.theme'] }) as HTMLInputElement).checked).toBe(true);
	expect(router.state.location.search).toBe('');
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
	mount();
	fireEvent.change(await screen.findByRole('textbox', { name: 'Heading' }), {
		target: { value: 'Updated' }
	});
	expect((screen.getByRole('radio', { name: /Test theme/ }) as HTMLInputElement).checked).toBe(true);
	fireEvent.click(screen.getByRole('button', { name: 'Save selection' }));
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
	const router = mount('?tab=theme&candidate=theme-row&version=1.0.0');
	const radio = await screen.findByRole('radio', { name: /Test theme/ });
	expect((radio as HTMLInputElement).checked).toBe(true);
	expect(screen.getByText('Unsaved')).toBeTruthy();
	expect(screen.getByText('None')).toBeTruthy();
	expect(service.putSiteTheme).not.toHaveBeenCalled();
	fireEvent.click(screen.getByRole('button', { name: 'Save selection' }));
	await waitFor(() => expect(service.putSiteTheme).toHaveBeenCalledExactlyOnceWith(
		'site', { themeId: 'theme', version: '1.0.0', themeConfig: {} }, '"theme-0"'
	));
	await waitFor(() => expect(router.state.location.search).toBe('?tab=theme'));
});
it('rejects a stale candidate version without selecting an equivalent row', async () => {
	vi.mocked(service.getSite).mockResolvedValue({ ...site, workspace: {
		themeSelectable: true, themeEnabled: true, deployable: false, buildable: false, hasCaddy: true
	} });
	vi.mocked(service.getSiteTheme).mockResolvedValue({ selection: selection(false), etag: '"theme-0"' });
	mount('?tab=theme&candidate=theme-row&version=1.1.0');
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
		.mockResolvedValue(task('confirmed-build', 'succeeded'));
	vi.mocked(service.listBuilds).mockResolvedValue([task('confirmed-build', 'succeeded')]);
	const router = mount();
	fireEvent.click(await screen.findByRole('button', { name: 'Build preview' }));
	const sync = await screen.findByRole('button', { name: en['settings.conflictAction'] });
	await waitFor(() => expect((screen.getByRole('button', { name: 'Build preview' }) as HTMLButtonElement).disabled).toBe(true));
	fireEvent.click(sync);
	await waitFor(() => expect((screen.getByRole('button', { name: 'Build preview' }) as HTMLButtonElement).disabled).toBe(false));
	fireEvent.click(screen.getByRole('button', { name: 'Build preview' }));
	expect(await screen.findByText('confirme')).toBeTruthy();
	expect(router.state.location.pathname).toBe('/sites/site/releases');
	expect(router.state.location.search).toBe('?tab=activity&buildId=confirmed-build');
	expect(service.createBuild).toHaveBeenNthCalledWith(1, 'site', undefined, 1);
	expect(service.createBuild).toHaveBeenNthCalledWith(2, 'site', undefined, 2);
});

it('opens a legacy deployment receipt with its failure details alongside the matching build', async () => {
	const failed: service.BuildTask = {
		...task('b41d8400-4353-4769-95f6-14cf87d61dd1', 'failed'),
		deploymentStatus: 'failed',
		failure: { stage: 'build', message: 'Build command exited.', exitCode: 1 }
	};
	vi.mocked(service.listBuilds).mockResolvedValue([failed, { ...failed, id: 'other-task' }]);
	const router = mount(`?task=${failed.id}`);
	expect(await screen.findByText(en['delivery.failed'])).toBeTruthy();
	expect(screen.getByText(/Exit code 1/)).toBeTruthy();
	expect(screen.getByText('Build command exited.')).toBeTruthy();
	expect(screen.queryByText('other-ta')).toBeNull();
	expect(screen.getByText(en['builds.status.failed'])).toBeTruthy();
	expect(router.state.location.search).toBe(`?task=${failed.id}`);
});

it('deploys the confirmed candidate with its saved revision and opens its deployment receipt', async () => {
	const newTheme = { ...theme, id: 'theme-row-next', version: '1.1.0' };
	const selected = selection(true, { heading: 'Published heading' });
	const next = { ...selected, theme: { ...selected.theme!, version: newTheme.version }, revision: 2 };
	const deployed: service.BuildTask = {
		...task('published-build', 'succeeded'),
		theme: next.theme,
		deploymentStatus: 'live',
		deploymentReleaseId: 'published-release'
	};
	vi.mocked(service.getSite).mockResolvedValue({ ...site, workspace: { ...site.workspace!, deployable: true } });
	vi.mocked(service.listThemes).mockResolvedValue([theme, newTheme]);
	vi.mocked(service.getSiteTheme).mockResolvedValue({ selection: selected, etag: '"theme-1"' });
	vi.mocked(service.putSiteTheme).mockResolvedValue({ selection: next, etag: '"theme-2"' });
	vi.mocked(service.listBuilds).mockResolvedValue([deployed]);
	vi.mocked(deployTheme).mockResolvedValue(deployed);
	const router = mount('?tab=theme&candidate=theme-row-next&version=1.1.0');
	const deploy = await screen.findByRole('button', { name: en['delivery.saveAndDeploy'] });
	fireEvent.click(deploy);
	const dialog = await screen.findByRole('dialog');
	expect(within(dialog).getByText('theme @ 1.1.0')).toBeTruthy();
	expect(service.putSiteTheme).not.toHaveBeenCalled();
	fireEvent.click(within(dialog).getByRole('button', { name: en['delivery.saveAndDeploy'] }));
	expect(await screen.findByText(en['delivery.live'])).toBeTruthy();
	expect(service.putSiteTheme).toHaveBeenCalledExactlyOnceWith(site.siteId, {
		themeId: 'theme', version: '1.1.0', themeConfig: { heading: 'Published heading' }
	}, '"theme-1"');
	expect(deployTheme).toHaveBeenCalledExactlyOnceWith(site.siteId, {
		themeId: 'theme', themeVersion: '1.1.0', themeSelectionRevision: 2
	}, undefined);
	expect(router.state.location.search).toBe('?tab=activity&buildId=published-build');
	expect(screen.getByText('publishe')).toBeTruthy();
});

it('preserves a theme draft when the user cancels switching deployment tabs', async () => {
	vi.mocked(service.getSiteTheme).mockResolvedValue({ selection: selection(true), etag: '"theme-1"' });
	const router = mount();
	fireEvent.change(await screen.findByRole('textbox', { name: 'Heading' }), { target: { value: 'Unsaved heading' } });
	fireEvent.click(screen.getByRole('radio', { name: en['delivery.activity'] }));
	const dialog = await screen.findByRole('dialog');
	fireEvent.click(within(dialog).getByRole('button', { name: en['draft.leaveCancel'] }));
	await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
	expect(router.state.location.search).toBe('?tab=theme');
	expect((screen.getByRole('textbox', { name: 'Heading' }) as HTMLInputElement).value).toBe('Unsaved heading');
	expect(service.putSiteTheme).not.toHaveBeenCalled();
});

it('does not return to the theme tab after a pending save completes on another tab', async () => {
	vi.mocked(service.getSiteTheme).mockResolvedValue({ selection: selection(false), etag: '"theme-0"' });
	let finishSave!: (result: Awaited<ReturnType<typeof service.putSiteTheme>>) => void;
	vi.mocked(service.putSiteTheme).mockReturnValueOnce(new Promise((resolve) => { finishSave = resolve; }));
	const router = mount('?tab=theme&candidate=theme-row&version=1.0.0');
	fireEvent.click(await screen.findByRole('button', { name: 'Save selection' }));
	await waitFor(() => expect(service.putSiteTheme).toHaveBeenCalledOnce());
	fireEvent.click(screen.getByRole('radio', { name: en['delivery.activity'] }));
	const dialog = await screen.findByRole('dialog');
	fireEvent.click(within(dialog).getByRole('button', { name: en['draft.leaveConfirm'] }));
	expect(await screen.findByText(en['delivery.emptyActivity'])).toBeTruthy();
	await act(async () => finishSave({ selection: selection(true), etag: '"theme-1"' }));
	expect(router.state.location.search).toBe('?tab=activity');
	expect(screen.getByText(en['delivery.emptyActivity'])).toBeTruthy();
	expect(loadSiteList).not.toHaveBeenCalled();
});

it(
	'edits glass in one local draft, isolates old versions, validates raw JSON and sends only on save',
	{ timeout: 15000 },
	async () => {
		const glassTheme = {
			...theme,
			themeId: 'fuyao-homepage',
			version: '27.3.4',
			name: 'Current glass',
			configSchema: { type: 'object', properties: { glass: glassSchema() } }
		};
		const older = {
			...glassTheme,
			id: 'older',
			name: 'Old theme',
			version: '27.3.3',
			configSchema: { type: 'object' }
		};
		vi.mocked(service.listThemes).mockResolvedValue([glassTheme, older]);
		const current = {
			...selection(true),
			theme: { themeId: glassTheme.themeId, version: glassTheme.version, manifestDigest: 'digest' }
		};
		vi.mocked(service.getSiteTheme).mockResolvedValue({ selection: current, etag: '"s1"' });
		vi.mocked(service.putSiteTheme).mockImplementation(async (_id, body) => ({
			selection: { ...current, themeConfig: body.themeConfig ?? {} },
			etag: '"s2"'
		}));
		mount();
		const tint = await screen.findByLabelText(en['glass.tint'],{},{timeout:5000});
		fireEvent.change(tint, { target: { value: '#dfecff' } });
		const json = screen.getByRole('textbox', {
			name: en['themes.configJson']
		}) as HTMLTextAreaElement;
		const text = json.value;
		expect(JSON.parse(text).glass.light.tint).toBe('#dfecff');
		expect(service.putSiteTheme).not.toHaveBeenCalled();
		expect(service.createBuild).not.toHaveBeenCalled();
		fireEvent.click(screen.getByRole('radio', { name: /Old theme/ }));
		expect(screen.queryByLabelText(en['glass.tint'])).toBeNull();
		expect(json.value).toBe('{}');
		fireEvent.click(screen.getByRole('radio', { name: /Current glass/ }));
		expect(json.value).toBe(text);
		fireEvent.change(json, { target: { value: '{"glass":{"dark":{"blur":999}}}' } });
		expect(screen.getByText(en['glass.invalid'])).toBeDefined();
		fireEvent.click(screen.getByRole('button', { name: en['themes.save'] }));
		expect(service.putSiteTheme).not.toHaveBeenCalled();
		fireEvent.change(json, { target: { value: text } });
		fireEvent.click(screen.getByRole('button', { name: en['themes.save'] }));
		await waitFor(() =>
			expect(service.putSiteTheme).toHaveBeenCalledWith(
				'site',
				{ themeId: glassTheme.themeId, version: glassTheme.version, themeConfig: JSON.parse(text) },
				'"s1"'
			)
		);
		expect(service.createBuild).not.toHaveBeenCalled();
	}
);
