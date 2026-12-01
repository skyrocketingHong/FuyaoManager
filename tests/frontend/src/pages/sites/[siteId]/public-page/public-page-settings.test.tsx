// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App as AntApp, ConfigProvider } from 'antd';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { PageHeaderProvider, usePageHeaderContent } from '../../../../../../../frontend/src/components/PageHeader';
import { setCsrfToken } from '../../../../../../../frontend/src/lib/api/client';
import type { PublicPageSettings as Settings } from '../../../../../../../frontend/src/lib/api/public-page';
import { setLocale } from '../../../../../../../frontend/src/lib/i18n/index';
import PublicPageSettings from '../../../../../../../frontend/src/pages/sites/[siteId]/public-page/PublicPageSettings';

const session = vi.hoisted(() => ({
	snapshot: { status: 'authenticated', user: { id: 'admin', platformRole: 'admin' } }
}));
vi.mock('../../../../../../../frontend/src/lib/session/index', () => ({
	subscribeSession: () => () => undefined,
	sessionSnapshot: () => session.snapshot,
	loadSession: vi.fn()
}));

const path = '/api/v1/sites/public-site/public-page';
const initial: Settings = {
	title: 'FuyaoManager',
	noticePreset: 'internal-network',
	notice: '',
	template: 'centered',
	colorScheme: 'system',
	background: 'aurora'
};
const fetchMock = vi.fn<typeof fetch>();

function settings(data: Settings, etag: string) {
	return new Response(JSON.stringify(data), { headers: { ETag: etag } });
}

function Header() {
	return <div role="toolbar">{usePageHeaderContent()?.actions}</div>;
}

function mount() {
	const router = createMemoryRouter([{
		path: '/sites/:siteId/public-page',
		element: (
			<ConfigProvider theme={{ token: { motion: false } }}>
				<AntApp>
					<PageHeaderProvider scope="public-page">
						<Header />
						<PublicPageSettings />
					</PageHeaderProvider>
				</AntApp>
			</ConfigProvider>
		)
	}], { initialEntries: ['/sites/public-site/public-page'] });
	render(<RouterProvider router={router} />);
}

function publishButton() {
	return within(screen.getByRole('toolbar')).getByRole<HTMLButtonElement>('button', { name: 'Publish page' });
}

async function choose(label: string, value: string) {
	fireEvent.mouseDown(await screen.findByRole('combobox', { name: label }));
	fireEvent.click(await screen.findByText(value, { selector: '.ant-select-item-option-content' }));
}

beforeEach(() => {
	fetchMock.mockReset();
	vi.stubGlobal('fetch', fetchMock);
	setLocale('en-US');
	setCsrfToken('public-page-csrf');
});

afterEach(() => {
	cleanup();
	setCsrfToken(null);
	vi.unstubAllGlobals();
});

it('publishes a validated document to its site with the current ETag', async () => {
	const changed: Settings = {
		...initial, title: 'Public access', noticePreset: 'custom', notice: 'Connect to the private network.', template: 'compact'
	};
	const plain: Settings = { ...changed, background: 'plain' };
	fetchMock
		.mockResolvedValueOnce(settings(initial, '"first"'))
		.mockResolvedValueOnce(settings(changed, '"second"'))
		.mockResolvedValueOnce(settings(plain, '"third"'));
	mount();
	expect(screen.queryByRole('button', { name: 'Publish page' })).toBeNull();
	const title = await screen.findByRole('textbox', { name: 'Page title' });
	expect(publishButton().disabled).toBe(true);
	fireEvent.change(title, { target: { value: '  Public access  ' } });
	await choose('Visitor notice', 'Custom');
	fireEvent.click(publishButton());
	const notice = await screen.findByRole<HTMLTextAreaElement>('textbox', { name: 'Custom notice' });
	expect(await screen.findByText('Enter a notice of 1 to 500 characters.')).toBeDefined();
	expect(notice.getAttribute('aria-invalid')).toBe('true');
	expect(fetchMock).toHaveBeenCalledTimes(1);
	fireEvent.change(notice, { target: { value: 'Connect to the private network.' } });
	await choose('Template', 'Compact');
	fireEvent.click(publishButton());
	await screen.findByText('Public page published.');
	await waitFor(() => expect(publishButton().disabled).toBe(true));
	await choose('Page background', 'Solid color');
	fireEvent.click(publishButton());
	await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
	expect(fetchMock).toHaveBeenNthCalledWith(2, path, expect.objectContaining({
		method: 'PUT',
		headers: expect.objectContaining({ 'If-Match': '"first"', 'X-CSRF-Token': 'public-page-csrf' }),
		body: JSON.stringify(changed)
	}));
	expect(fetchMock).toHaveBeenNthCalledWith(3, path, expect.objectContaining({
		method: 'PUT',
		headers: expect.objectContaining({ 'If-Match': '"second"' }),
		body: JSON.stringify(plain)
	}));
	await waitFor(() => expect(publishButton().disabled).toBe(true));
}, 15000);

it('refreshes an intervening change and retains the locally edited title', async () => {
	const latest: Settings = { ...initial, background: 'plain' };
	const merged: Settings = { ...latest, title: 'Local title' };
	fetchMock
		.mockResolvedValueOnce(settings(initial, '"first"'))
		.mockResolvedValueOnce(new Response(JSON.stringify({ code: 'precondition_failed' }), { status: 412 }))
		.mockResolvedValueOnce(settings(latest, '"second"'))
		.mockResolvedValueOnce(settings(merged, '"third"'));
	mount();
	fireEvent.change(await screen.findByRole('textbox', { name: 'Page title' }), {
		target: { value: 'Local title' }
	});
	fireEvent.click(publishButton());
	const sync = await screen.findByRole('button', { name: 'Sync and keep editing' });
	expect(publishButton().disabled).toBe(true);
	fireEvent.click(sync);
	await waitFor(() => expect(publishButton().disabled).toBe(false));
	expect(screen.getByDisplayValue('Local title')).toBeDefined();
	fireEvent.click(publishButton());
	await screen.findByText('Public page published.');
	expect(fetchMock).toHaveBeenNthCalledWith(4, path, expect.objectContaining({
		method: 'PUT',
		headers: expect.objectContaining({ 'If-Match': '"second"' }),
		body: JSON.stringify(merged)
	}));
}, 15000);

it('explains an unavailable deployment and retries the site read', async () => {
	fetchMock
		.mockResolvedValueOnce(new Response(JSON.stringify({ code: 'public_page_unavailable' }), { status: 503 }))
		.mockResolvedValueOnce(settings(initial, '"first"'));
	mount();
	await screen.findByText('The public page is unavailable. Check the Caddy registration and publication directory.');
	expect(screen.queryByRole('textbox', { name: 'Page title' })).toBeNull();
	expect(screen.queryByRole('button', { name: 'Publish page' })).toBeNull();
	expect(fetchMock).toHaveBeenCalledTimes(1);
	fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
	await screen.findByRole('textbox', { name: 'Page title' });
	expect(fetchMock).toHaveBeenCalledTimes(2);
	expect(fetchMock).toHaveBeenLastCalledWith(path, expect.objectContaining({ method: 'GET' }));
});
