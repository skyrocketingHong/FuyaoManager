// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App as AntApp, ConfigProvider } from 'antd';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { PageHeaderProvider, usePageHeaderContent } from 'manager-ui/forms';
import CaddySitePage from '../../../../../../../frontend/src/pages/sites/[siteId]/caddy/CaddySitePage';
import { ApiError } from '../../../../../../../frontend/src/lib/api/client';
import { setLocale } from '../../../../../../../frontend/src/lib/i18n/index';
import * as service from '../../../../../../../frontend/src/lib/api/caddy';

const runtime = vi.hoisted(() => ({
	role: 'owner',
	state: { status: 'authenticated', user: { id: 'admin', platformRole: 'admin' } }
}));
vi.mock('../../../../../../../frontend/src/lib/session/index', () => ({
	sessionSnapshot: () => runtime.state,
	subscribeSession: () => () => undefined,
	loadSession: vi.fn()
}));
vi.mock('../../../../../../../frontend/src/components/layout/SiteBoundary', () => ({
	useRefreshCurrentSite: () => undefined,
	useCurrentSite: () => ({ siteId: 'site', name: 'Managed website', role: runtime.role })
}));
vi.mock('../../../../../../../frontend/src/lib/sites/site-list', () => ({
	loadSiteList: vi.fn().mockResolvedValue(undefined)
}));
vi.mock('../../../../../../../frontend/src/lib/api/caddy', async (original) => ({
	...(await original<typeof service>()),
	getCaddyConfig: vi.fn(),
	changeCaddyConfig: vi.fn()
}));

const settings: service.CaddySettings = {
	compression: 'preserve',
	cacheControl: 'preserve',
	securityHeaders: 'preserve'
};
function record(
	revision = 1,
	status: service.CaddyHistory['status'] = 'applied',
	values = settings
): service.CaddyHistory {
	return { revision, settings: { ...values }, status, createdAt: '2026-01-01T00:00:00Z' };
}
function config(
	revision = 1,
	state: 'applied' | 'draft' | 'validated' = 'applied',
	values = settings
): service.CaddyEnvelope {
	return {
		etag: `"${revision}-${state}"`,
		data: {
			siteId: 'site',
			sourceKey: 'source',
			kind: 'static',
			managementMode: 'platform',
			definition: { hosts: ['test.invalid'], listen: [':443'], root: '/srv/test' },
			present: true,
			syncedAt: '2026-01-01T00:00:00Z',
			capabilities: { convert: false, edit: true, validate: true, deploy: true },
			settingsCapabilities: { compression: true, cacheControl: true, securityHeaders: true },
			management: {
				revision,
				appliedRevision: state === 'applied' ? revision : 1,
				validatedRevision: state === 'validated' ? revision : null,
				settings: { ...values },
				sourceDigest: 'source-digest',
				updatedAt: '2026-01-01T00:00:00Z',
				history: [record(revision, state, values)]
			}
		}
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
function mount(search = '') {
	const router = createMemoryRouter(
		[
			{
				path: '/sites/:siteId/caddy',
				element: (
					<ConfigProvider theme={{ token: { motion: false } }}>
						<AntApp>
							<PageHeaderProvider scope="caddy">
								<Header />
								<CaddySitePage />
							</PageHeaderProvider>
						</AntApp>
					</ConfigProvider>
				),
				errorElement: <div>route-crash</div>
			}
		],
		{ initialEntries: [`/sites/site/caddy${search}`] }
	);
	render(<RouterProvider router={router} />);
	return router;
}
async function choose(label: string, value: string) {
	fireEvent.mouseDown(await screen.findByRole('combobox', { name: label }));
	fireEvent.click(await screen.findByText(value, { selector: '.ant-select-item-option-content' }));
}
function button(label: string) {
	return screen.getByRole('button', { name: label }) as HTMLButtonElement;
}
function disabled(label: string) {
	const action = button(label);
	return action.disabled || action.getAttribute('aria-disabled') === 'true';
}
async function confirm(title: string, action: string) {
	const dialog = await screen.findByRole('dialog', { name: title });
	fireEvent.click(within(dialog).getByRole('button', { name: action }));
	await waitFor(() => expect(screen.queryByRole('dialog', { name: title })).toBeNull());
}
beforeEach(() => {
	vi.stubEnv('NODE_ENV', 'development');
	vi.clearAllMocks();
	localStorage.clear();
	setLocale('en-US');
	runtime.role = 'owner';
	runtime.state = { status: 'authenticated', user: { id: 'admin', platformRole: 'admin' } };
	vi.mocked(service.getCaddyConfig).mockResolvedValue(config());
});
afterEach(() => {
	cleanup();
	vi.unstubAllEnvs();
	vi.unstubAllGlobals();
});

it('saves a conditional draft, revalidates it and requires confirmation before deployment', async () => {
	const changed = { ...settings, compression: 'gzip' as const };
	vi.mocked(service.changeCaddyConfig)
		.mockResolvedValueOnce(config(2, 'draft', changed))
		.mockResolvedValueOnce(config(2, 'validated', changed))
		.mockResolvedValueOnce(config(2, 'validated', changed))
		.mockResolvedValueOnce(config(2, 'applied', changed));
	mount();
	await choose('Compression', 'gzip');
	fireEvent.click(button('Save draft'));
	await waitFor(() =>
		expect(service.changeCaddyConfig).toHaveBeenNthCalledWith(1, 'site', 'draft', '"1-applied"', {
			settings: changed
		})
	);
	await waitFor(() => expect(disabled('Validate')).toBe(false));
	expect(disabled('Deploy configuration')).toBe(true);
	fireEvent.click(button('Validate'));
	await waitFor(() =>
		expect(service.changeCaddyConfig).toHaveBeenNthCalledWith(
			2,
			'site',
			'validate',
			'"2-draft"',
			{}
		)
	);
	await waitFor(() => expect(disabled('Deploy configuration')).toBe(false));
	expect(disabled('Validate')).toBe(false);
	fireEvent.click(button('Validate'));
	await waitFor(() =>
		expect(service.changeCaddyConfig).toHaveBeenNthCalledWith(
			3,
			'site',
			'validate',
			'"2-validated"',
			{}
		)
	);
	await waitFor(() => expect(disabled('Deploy configuration')).toBe(false));
	fireEvent.click(button('Deploy configuration'));
	expect(service.changeCaddyConfig).toHaveBeenCalledTimes(3);
	await confirm('Deploy Caddy configuration', 'Deploy configuration');
	expect(service.changeCaddyConfig).toHaveBeenNthCalledWith(
		4,
		'site',
		'deploy',
		'"2-validated"',
		{}
	);
	await waitFor(() => expect(disabled('Save draft')).toBe(true));
	expect(disabled('Deploy configuration')).toBe(true);
	expect(screen.queryByText('route-crash')).toBeNull();
});

it('retains the local draft and original ETag when saving conflicts', async () => {
	vi.mocked(service.changeCaddyConfig).mockRejectedValue(
		new ApiError(412, 'precondition_failed', '', '"new"')
	);
	mount();
	await choose('Compression', 'gzip');
	fireEvent.click(button('Save draft'));
	expect(
		await screen.findByText(
			'The settings changed on the server after you loaded them. Your edits are still in the form.'
		)
	).toBeDefined();
	expect(disabled('Save draft')).toBe(false);
	fireEvent.click(button('Save draft'));
	await waitFor(() => expect(service.changeCaddyConfig).toHaveBeenCalledTimes(2));
	expect(service.changeCaddyConfig).toHaveBeenLastCalledWith('site', 'draft', '"1-applied"', {
		settings: { ...settings, compression: 'gzip' }
	});
});

it('converts only with a backend capability and preserves a separate deployment step', async () => {
	const imported = config();
	imported.data.managementMode = 'caddy';
	imported.data.management = null;
	imported.data.capabilities = { convert: true, edit: false, validate: false, deploy: false };
	vi.mocked(service.getCaddyConfig).mockResolvedValue(imported);
	vi.mocked(service.changeCaddyConfig).mockResolvedValue(config());
	mount();
	fireEvent.click(await screen.findByRole('button', { name: 'Convert to platform management' }));
	expect(service.changeCaddyConfig).not.toHaveBeenCalled();
	expect(
		await screen.findByText(/Current running content and existing rules are retained/)
	).toBeDefined();
	await confirm('Convert configuration management', 'Convert to platform management');
	expect(service.changeCaddyConfig).toHaveBeenCalledExactlyOnceWith(
		'site',
		'convert',
		'"1-applied"',
		{}
	);
	expect(disabled('Save draft')).toBe(true);
	expect(disabled('Deploy configuration')).toBe(true);
});

it('keeps an unregistered static source read-only rather than inferring conversion from kind', async () => {
	const imported = config();
	imported.data.management = null;
	imported.data.managementMode = 'caddy';
	imported.data.capabilities = { convert: false, edit: false, validate: false, deploy: false };
	imported.data.unavailableReason = 'operator_registration_required';
	vi.mocked(service.getCaddyConfig).mockResolvedValue(imported);
	mount();
	expect(
		await screen.findByText('An operator must register configuration-write access for this site.')
	).toBeDefined();
	expect(screen.queryByRole('button', { name: 'Convert to platform management' })).toBeNull();
	expect(screen.queryByRole('combobox')).toBeNull();
	expect(service.changeCaddyConfig).not.toHaveBeenCalled();
});

it.each([
	['viewer', 'admin'],
	['owner', 'member']
])(
	'prevents changes for site %s and platform %s despite stale capabilities',
	async (siteRole, platformRole) => {
		runtime.role = siteRole;
		runtime.state = { ...runtime.state, user: { ...runtime.state.user, platformRole } };
		mount();
		expect(
			await screen.findByText(
				'Configuration changes require a platform administrator with the site owner role.'
			)
		).toBeDefined();
		expect(
			(screen.getByRole('combobox', { name: 'Compression' }) as HTMLInputElement).disabled
		).toBe(true);
		expect(screen.queryByRole('button', { name: 'Save draft' })).toBeNull();
		expect(screen.queryByRole('button', { name: 'Deploy configuration' })).toBeNull();
	}
);

it('honors each registered setting capability', async () => {
	const limited = config();
	limited.data.settingsCapabilities = {
		compression: true,
		cacheControl: false,
		securityHeaders: false
	};
	vi.mocked(service.getCaddyConfig).mockResolvedValue(limited);
	mount();
	expect(
		((await screen.findByRole('combobox', { name: 'Compression' })) as HTMLInputElement).disabled
	).toBe(false);
	expect(
		(screen.getByRole('combobox', { name: 'Cache-Control' }) as HTMLInputElement).disabled
	).toBe(true);
	expect(
		(screen.getByRole('combobox', { name: 'Security response headers' }) as HTMLInputElement)
			.disabled
	).toBe(true);
});

it('confirms a historical applied revision before rolling back with the latest ETag', async () => {
	const current = config(3);
	current.data.management!.history = [record(1), record(2, 'draft'), record(3)];
	vi.mocked(service.getCaddyConfig).mockResolvedValue(current);
	vi.mocked(service.changeCaddyConfig).mockResolvedValue(config(4));
	mount('?tab=history');
	fireEvent.click(await screen.findByRole('button', { name: 'Roll back and deploy' }));
	expect(service.changeCaddyConfig).not.toHaveBeenCalled();
	await confirm('Restore applied configuration', 'Roll back and deploy');
	expect(service.changeCaddyConfig).toHaveBeenCalledExactlyOnceWith(
		'site',
		'rollback',
		'"3-applied"',
		{ revision: 1 }
	);
});

it('shows an uncertain runtime state without exposing write actions', async () => {
	const unavailable = config(2, 'validated');
	unavailable.data.capabilities = { convert: false, edit: false, validate: false, deploy: false };
	unavailable.data.unavailableReason = 'caddy_runtime_uncertain';
	vi.mocked(service.getCaddyConfig).mockResolvedValue(unavailable);
	mount();
	expect(
		await screen.findByText(
			'The reload state is uncertain. An operator must verify the active Caddy configuration.'
		)
	).toBeDefined();
	expect(screen.queryByRole('button', { name: 'Deploy configuration' })).toBeNull();
});

it('dismisses a deployment confirmation when navigating to a different site', async () => {
	// Node's Request rejects jsdom's AbortSignal during router navigation.
	const NativeRequest = globalThis.Request;
	vi.stubGlobal(
		'Request',
		class extends NativeRequest {
			constructor(input: RequestInfo | URL, init?: RequestInit) {
				super(input, init ? { ...init, signal: undefined } : init);
			}
		}
	);
	vi.mocked(service.getCaddyConfig).mockResolvedValue(config(2, 'validated'));
	const router = mount();
	fireEvent.click(await screen.findByRole('button', { name: 'Deploy configuration' }));
	await screen.findByRole('dialog', { name: 'Deploy Caddy configuration' });
	const next = config();
	next.data.siteId = 'other';
	vi.mocked(service.getCaddyConfig).mockResolvedValue(next);
	await act(async () => {
		await router.navigate('/sites/other/caddy');
	});
	await waitFor(() =>
		expect(screen.queryByRole('dialog', { name: 'Deploy Caddy configuration' })).toBeNull()
	);
	expect(service.changeCaddyConfig).not.toHaveBeenCalled();
});

it('keeps the applied redirect visible while editing a different draft target', async () => {
	const entrance = { enabled: true, hosts: ['a.example.test'], listener: 'web', redirectUrl: 'https://old.example.test/', redirectStatus: 302 as const };
	const saved = config(1, 'applied', { ...settings, entrance });
	Object.assign(saved.data, {
		kind: 'redirect',
		sourceKey: 'managed-redirect-12345678-1234-4123-8123-123456789abc',
		appliedEntrance: entrance,
		originUrl: 'http://a.example.test:8080',
		entranceOptions: { domains: ['*.example.test'], listeners: [{ id: 'web', ip: '127.0.0.1', port: 8080, protocol: 'http' }], upstreams: [] }
	});
	vi.mocked(service.getCaddyConfig).mockResolvedValue(saved);
	vi.mocked(service.changeCaddyConfig).mockResolvedValue(saved);
	mount();
	expect(await screen.findByRole('link', { name: 'http://a.example.test:8080' })).toBeDefined();
	const target = await screen.findByRole('textbox', { name: 'Redirect target' });
	fireEvent.change(target, { target: { value: 'https://new.example.test/' } });
	fireEvent.click(button('Save draft'));
	await waitFor(() => expect(service.changeCaddyConfig).toHaveBeenCalledWith('site', 'draft', '"1-applied"', {
		settings: { ...settings, entrance: { ...entrance, redirectUrl: 'https://new.example.test/' } }
	}));
});
