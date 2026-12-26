// @vitest-environment jsdom
import { afterAll, afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App as AntApp, ConfigProvider } from 'antd';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import SitesPage from '../../../../../frontend/src/pages/sites/SitesPage';
import { setLocale } from '../../../../../frontend/src/lib/i18n/index';
import { createSite, type Site } from '../../../../../frontend/src/lib/api/management';
vi.hoisted(() => {
	vi.stubEnv('NODE_ENV', 'development');
});
afterAll(() => vi.unstubAllEnvs());
vi.mock('../../../../../frontend/src/lib/api/management', async (original) => ({
	...(await original<object>()),
	createSite: vi.fn(),
	listThemes: vi.fn().mockResolvedValue([])
}));
vi.mock('../../../../../frontend/src/lib/api/content', async (original) => ({
	...(await original<object>()),
	getPlatformContent: vi.fn().mockResolvedValue({
		canEdit: true,
		counts: { posts: 12, albums: 3, photos: 42, places: 8, friends: 4 },
		amap: {}
	})
}));

const runtime = vi.hoisted(() => ({
	state: { status: 'authenticated', user: { id: 'admin', platformRole: 'admin' } },
	sites: { status: 'ready', sites: [] as Site[] }
}));
vi.mock('../../../../../frontend/src/lib/session/index', () => ({
	sessionSnapshot: () => runtime.state,
	subscribeSession: () => () => undefined,
	loadSession: vi.fn()
}));
vi.mock('../../../../../frontend/src/lib/sites/site-list', () => ({
	siteListSnapshot: () => runtime.sites,
	subscribeSiteList: () => () => undefined,
	loadSiteList: vi.fn().mockResolvedValue(undefined),
	upsertSite: vi.fn()
}));
function site(siteId: string, kind: Site['kind'], managementMode: Site['managementMode']): Site {
	return {
		siteId,
		kind,
		managementMode,
		slug: siteId,
		name: `${siteId} website`,
		role: 'owner',
		visibility: 'private',
		provisionState: 'ready',
		settingsRevision: 1,
		description: '',
		defaultLocale: 'en-US',
		createdAt: '2026-01-01T00:00:00Z',
		updatedAt: '2026-01-01T00:00:00Z'
	};
}
beforeEach(() => {
	localStorage.clear();
	setLocale('en-US');
	vi.clearAllMocks();
});
afterEach(cleanup);

function mount() {
	const router = createMemoryRouter([{ path: '/', element: <SitesPage /> }]);
	return render(
		<ConfigProvider theme={{ token: { motion: false } }}>
			<AntApp>
				<RouterProvider router={router} />
			</AntApp>
		</ConfigProvider>
	);
}

it('groups by configuration ownership independently of site kind and links to the proper workspace', async () => {
	runtime.sites = {
		status: 'ready',
		sites: [
			site('theme', 'theme', 'platform'),
			site('adopted-static', 'static', 'platform'),
			site('redirect', 'redirect', 'caddy'),
			{
				...site('notice', 'public_page', 'caddy'),
				workspace: {
					themeEnabled: false, themeSelectable: false, buildable: false, deployable: false,
					hasCaddy: true, publicPage: true
				}
			},
			site('missing-mode', 'static', undefined)
		]
	};
	mount();
	const platform = screen.getByRole('region', { name: 'Platform deployment management' });
	const caddy = screen.getByRole('region', { name: 'Caddy configuration management' });
	const unknown = screen.getByRole('region', { name: 'Unclassified sites' });
	expect(within(platform).getByRole('link', { name: 'theme website' })).toBeDefined();
	expect(within(platform).getByRole('link', { name: 'adopted-static website' })).toBeDefined();
	expect(within(platform).queryByText('redirect website')).toBeNull();
	expect(within(caddy).getByRole('link', { name: 'redirect website' })).toBeDefined();
	expect(within(unknown).getByRole('link', { name: 'missing-mode website' })).toBeDefined();
	const themeRow = within(platform).getByText('theme website').closest('tr')!;
	const staticRow = within(platform).getByText('adopted-static website').closest('tr')!;
	const redirectRow = within(caddy).getByText('redirect website').closest('tr')!;
	const publicPageRow = within(caddy).getByText('notice website').closest('tr')!;
	expect(within(themeRow).getByRole('link', { name: 'Deployments' }).getAttribute('href')).toBe(
		'/sites/theme/releases'
	);
	expect(within(staticRow).getByRole('link', { name: 'Addresses and routes' }).getAttribute('href')).toBe(
		'/sites/adopted-static/caddy'
	);
	expect(within(redirectRow).getByRole('link', { name: 'Addresses and routes' }).getAttribute('href')).toBe(
		'/sites/redirect/caddy'
	);
	expect(within(publicPageRow).getByText('Public page')).toBeDefined();
	expect(within(publicPageRow).getByRole('link', { name: 'notice website' }).getAttribute('href')).toBe('/sites/notice');
	expect(within(publicPageRow).getByRole('link', { name: 'Edit public page' }).getAttribute('href')).toBe(
		'/sites/notice/public-page'
	);
	expect(screen.queryByRole('button', { name: 'Convert to platform management' })).toBeNull();
	expect(await screen.findByText('42')).toBeDefined();
});

it('keeps a dirty create form until the user confirms discarding it', async () => {
	runtime.sites = { status: 'ready', sites: [] };
	mount();
	const open = () => fireEvent.click(screen.getByRole('button', { name: 'Create site' }));
	open();
	const dialog = await screen.findByRole('dialog', { name: 'Create site' });
	fireEvent.change(within(dialog).getByRole('textbox', { name: 'Description' }), {
		target: { value: 'A saved draft is not required to keep typing' }
	});
	fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
	const confirm = await screen.findByRole('dialog', { name: 'Unsaved changes' });
	fireEvent.click(within(confirm).getByRole('button', { name: 'Keep editing' }));
	await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Unsaved changes' })).toBeNull());
	expect(within(dialog).getByDisplayValue('A saved draft is not required to keep typing')).toBeDefined();
	fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
	fireEvent.click(within(await screen.findByRole('dialog', { name: 'Unsaved changes' })).getByRole('button', { name: 'Leave' }));
	await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Create site' })).toBeNull());
	open();
	expect((await screen.findByRole('textbox', { name: 'Description' }) as HTMLTextAreaElement).value).toBe('');
});

it('checks the site list when creation was unconfirmed without repeating the write', async () => {
	runtime.sites = { status: 'ready', sites: [] };
	vi.mocked(createSite).mockRejectedValueOnce(new TypeError('Network unavailable'));
	mount();
	fireEvent.click(screen.getByRole('button', { name: 'Create site' }));
	const dialog = within(await screen.findByRole('dialog', { name: 'Create site' }));
	fireEvent.change(dialog.getByRole('textbox', { name: 'Name' }), { target: { value: 'My site' } });
	fireEvent.change(dialog.getByRole('textbox', { name: 'Slug' }), { target: { value: 'my-site' } });
	fireEvent.click(dialog.getByRole('button', { name: 'Create' }));
	expect(await dialog.findByText(/creation result is unconfirmed/)).toBeDefined();
	expect((dialog.getByRole('button', { name: 'Create' }) as HTMLButtonElement).disabled).toBe(true);
	runtime.sites = { status: 'ready', sites: [site('my-site', 'theme', 'platform')] };
	fireEvent.click(dialog.getByRole('button', { name: 'Refresh' }));
	await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Create site' })).toBeNull());
	expect(createSite).toHaveBeenCalledTimes(1);
});
