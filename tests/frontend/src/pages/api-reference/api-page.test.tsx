// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App as AntApp, ConfigProvider } from 'antd';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import ApiPage from '../../../../../frontend/src/pages/api-reference/ApiPage';
import { PageHeaderProvider, usePageHeaderContent } from '../../../../../frontend/src/components/PageHeader';
import { api } from '../../../../../frontend/src/lib/api/client';
import { setLocale } from '../../../../../frontend/src/lib/i18n/index';
import { getVisibleButton } from '../../../../fixtures/visible-button';

vi.mock('../../../../../frontend/src/lib/api/client', async (original) => ({
	...(await original<typeof import('../../../../../frontend/src/lib/api/client')>()),
	api: vi.fn()
}));
vi.mock('../../../../../frontend/src/lib/session/index', () => {
	const session = {
		status: 'authenticated',
		user: { id: 'admin', username: 'admin', platformRole: 'admin' }
	};
	return { sessionSnapshot: () => session, subscribeSession: () => () => {}, loadSession: vi.fn() };
});
const contract = {
	openapi: '3.0.3',
	info: { title: 'Manager API', version: '1.0.0' },
	security: [{ sessionCookie: [] }],
	components: { securitySchemes: { sessionCookie: { in: 'cookie', name: 'manager-session' } } },
	paths: {
		'/api/v1/sites/{siteId}': {
			get: {
				summary: 'Read site',
				tags: ['Sites'],
				parameters: [{ name: 'siteId', in: 'path', required: true, schema: { type: 'string' } }],
				responses: { 200: { description: 'Site response' } }
			}
		},
		'/api/v1/auth/login': {
			post: {
				summary: 'Sign-in',
				tags: ['Auth'],
				security: [],
				responses: { 204: { description: 'Signed in' } }
			}
		}
	}
};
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
function mount(initialEntry = '/api') {
	const router = createMemoryRouter([{
		path: '/api',
		element: (
			<PageHeaderProvider scope="api">
				<Header />
				<ApiPage />
			</PageHeaderProvider>
		)
	}], { initialEntries: [initialEntry] });
	const view = render(
		<ConfigProvider theme={{ token: { motion: false } }}>
			<AntApp>
				<RouterProvider router={router} />
			</AntApp>
		</ConfigProvider>
	);
	return { ...view, router };
}
beforeEach(() => {
	vi.stubEnv('NODE_ENV', 'development');
	vi.clearAllMocks();
	localStorage.clear();
	setLocale('en-US');
	vi.mocked(api).mockResolvedValue({ data: contract, etag: null });
});
afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
	vi.unstubAllGlobals();
});

it('loads the authenticated contract, opens inline parameter/response details and filters operations', async () => {
	mount();
	const expandButton = await screen.findByRole('button', { name: /Read site/, expanded: false });
	fireEvent.click(expandButton);
	expect(expandButton.getAttribute('aria-expanded')).toBe('true');
	expect(await screen.findByRole('heading', { name: 'Request parameters' })).toBeDefined();
	expect(screen.getByText('siteId')).toBeDefined();
	expect(screen.getByRole('heading', { name: '200 Site response' })).toBeDefined();
	fireEvent.change(screen.getByRole('textbox', { name: 'Search API' }), {
		target: { value: 'sign-in' }
	});
	expect(screen.queryByText('/api/v1/sites/{siteId}')).toBeNull();
	expect(screen.getByRole('button', { name: /Sign-in/ })).toBeDefined();
	expect(screen.getByText('2 operations, showing 1')).toBeDefined();
	fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
	expect(screen.getByText('/api/v1/sites/{siteId}')).toBeDefined();
	expect(api).toHaveBeenCalledWith(
		'GET',
		'/api/v1/openapi',
		expect.objectContaining({ signal: expect.any(AbortSignal) })
	);
});

it('restores an operation from the URL and opens and closes details with the keyboard', async () => {
	const { router } = mount(`/api?${new URLSearchParams({ q: '/api/v1', operation: 'GET /api/v1/sites/{siteId}' })}`);
	const read = await screen.findByRole('button', { name: /Read site/, expanded: true });
	const signIn = screen.getByRole('button', { name: /Sign-in/, expanded: false });
	const response = screen.getByRole('heading', { name: '200 Site response' });
	expect(document.getElementById(read.getAttribute('aria-controls')!)?.contains(response)).toBe(true);

	fireEvent.keyDown(signIn, { key: 'Enter' });
	expect(await screen.findByRole('heading', { name: '204 Signed in' })).toBeDefined();
	expect(read.getAttribute('aria-expanded')).toBe('false');
	expect(signIn.getAttribute('aria-expanded')).toBe('true');
	let params = new URLSearchParams(router.state.location.search);
	expect(params.get('operation')).toBe('POST /api/v1/auth/login');
	expect(params.get('q')).toBe('/api/v1');

	fireEvent.keyDown(signIn, { key: ' ' });
	await waitFor(() => expect(signIn.getAttribute('aria-expanded')).toBe('false'));
	params = new URLSearchParams(router.state.location.search);
	expect(params.has('operation')).toBe(false);
	await waitFor(() => expect(screen.queryByRole('heading', { name: '204 Signed in' })).toBeNull());
});

it('keeps the current deep link and focus when a detail transition is reversed before capture', async () => {
	const { router } = mount('/api?q=%2Fapi%2Fv1');
	const read = await screen.findByRole('button', { name: /Read site/, expanded: false });
	read.focus();
	const skipped = vi.fn();
	const start = vi.fn((_options: StartViewTransitionOptions) => ({
		finished: new Promise<void>(() => {}),
		skipTransition: skipped
	}));
	vi.stubGlobal('CSS', { ...globalThis.CSS, supports: () => true });
	Object.defineProperty(document, 'startViewTransition', { configurable: true, value: start });

	try {
		fireEvent.keyDown(read, { key: 'Enter' });
		const options = start.mock.lastCall?.[0];
		expect(options?.types).toEqual(['local-disclosure', 'local-disclosure-keyboard']);
		fireEvent.keyDown(read, { key: 'Enter' });
		expect(skipped).toHaveBeenCalledOnce();
		await act(async () => { await options?.update?.(); });
		expect(router.state.location.search).toBe('?q=%2Fapi%2Fv1');
		expect(read.getAttribute('aria-expanded')).toBe('false');
		expect(document.activeElement).toBe(read);
	} finally {
		Reflect.deleteProperty(document, 'startViewTransition');
	}
});

it('retries errors and provides real copy/download actions with cleanup', async () => {
	const sitePath = '/api/v1/sites/{siteId}';
	vi.mocked(api).mockRejectedValueOnce(new TypeError('offline'));
	const writeText = vi.fn().mockResolvedValue(undefined);
	Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
	const NativeURL = URL;
	const createObjectURL = vi.fn().mockReturnValue('blob:contract');
	const revokeObjectURL = vi.fn();
	vi.stubGlobal(
		'URL',
		class extends NativeURL {
			static createObjectURL = createObjectURL;
			static revokeObjectURL = revokeObjectURL;
		}
	);
	const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
	const { container } = mount();
	fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
	fireEvent.click(await screen.findByRole('button', { name: /Read site/, expanded: false }));
	const operationHeading = (await screen.findByText(`GET ${sitePath}`)).parentElement!;
	const copyButton = getVisibleButton(operationHeading, 'Copy path');
	await act(async () => {
		fireEvent.click(copyButton);
	});
	expect(writeText).toHaveBeenCalledWith(sitePath);
	expect(getVisibleButton(operationHeading, 'Copied')).toBe(copyButton);
	fireEvent.click(getVisibleButton(container, 'Download OpenAPI'));
	expect(createObjectURL).toHaveBeenCalledTimes(1);
	expect((click.mock.contexts[0] as HTMLAnchorElement | undefined)?.download).toBe(
		'fuyao-manager-openapi.json'
	);
	cleanup();
	expect(revokeObjectURL).toHaveBeenCalledWith('blob:contract');
});
