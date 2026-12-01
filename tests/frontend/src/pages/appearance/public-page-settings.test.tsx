// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App as AntApp } from 'antd';
import { setCsrfToken } from '../../../../../frontend/src/lib/api/client';
import type { PublicPageAppearance } from '../../../../../frontend/src/lib/api/public-page';
import { setLocale } from '../../../../../frontend/src/lib/i18n/index';
import PublicPageSettings from '../../../../../frontend/src/pages/appearance/PublicPageSettings';

const session = vi.hoisted(() => ({ snapshot: {} as object }));
vi.mock('../../../../../frontend/src/lib/session/index', () => ({
	subscribeSession: () => () => undefined,
	sessionSnapshot: () => session.snapshot,
	loadSession: vi.fn()
}));

const initial: PublicPageAppearance = { colorScheme: 'system', background: 'aurora' };
const fetchMock = vi.fn<typeof fetch>();

function appearance(data: PublicPageAppearance, etag: string) {
	return new Response(JSON.stringify(data), { headers: { ETag: etag } });
}

function mount() {
	render(<AntApp><PublicPageSettings /></AntApp>);
}

function saveButton() {
	return screen.getByRole<HTMLButtonElement>('button', { name: 'Save' });
}

beforeEach(() => {
	fetchMock.mockReset();
	vi.stubGlobal('fetch', fetchMock);
	setLocale('en-US');
	setCsrfToken('public-page-csrf');
	session.snapshot = { status: 'authenticated', user: { id: 'admin', platformRole: 'admin' } };
});

afterEach(() => {
	cleanup();
	setCsrfToken(null);
	vi.unstubAllGlobals();
});

it('saves only on confirmation and uses each response ETag for the following save', async () => {
	const dark = { ...initial, colorScheme: 'dark' } as const;
	const plain = { ...dark, background: 'plain' } as const;
	fetchMock
		.mockResolvedValueOnce(appearance(initial, '"first"'))
		.mockResolvedValueOnce(appearance(dark, '"second"'))
		.mockResolvedValueOnce(appearance(plain, '"third"'));
	mount();
	const darkChoice = await screen.findByRole('radio', { name: 'Dark' });
	expect(saveButton().disabled).toBe(true);
	fireEvent.click(darkChoice);
	expect(fetchMock).toHaveBeenCalledTimes(1);
	fireEvent.click(saveButton());
	await screen.findByText('Public page appearance saved.');
	await waitFor(() => expect(saveButton().disabled).toBe(true));
	fireEvent.click(screen.getByRole('radio', { name: 'Solid color' }));
	fireEvent.click(saveButton());
	await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
	expect(fetchMock).toHaveBeenNthCalledWith(2, '/api/v1/admin/public-page', expect.objectContaining({
		method: 'PUT',
		headers: expect.objectContaining({ 'If-Match': '"first"', 'X-CSRF-Token': 'public-page-csrf' }),
		body: JSON.stringify(dark)
	}));
	expect(fetchMock).toHaveBeenNthCalledWith(3, '/api/v1/admin/public-page', expect.objectContaining({
		method: 'PUT',
		headers: expect.objectContaining({ 'If-Match': '"second"' }),
		body: JSON.stringify(plain)
	}));
	await waitFor(() => expect(saveButton().disabled).toBe(true));
}, 15000);

it('syncs an intervening change while retaining the locally edited field', async () => {
	const latest = { ...initial, background: 'plain' } as const;
	const merged = { ...latest, colorScheme: 'dark' } as const;
	fetchMock
		.mockResolvedValueOnce(appearance(initial, '"first"'))
		.mockResolvedValueOnce(new Response(JSON.stringify({ code: 'precondition_failed' }), { status: 412 }))
		.mockResolvedValueOnce(appearance(latest, '"second"'))
		.mockResolvedValueOnce(appearance(merged, '"third"'));
	mount();
	fireEvent.click(await screen.findByRole('radio', { name: 'Dark' }));
	fireEvent.click(saveButton());
	const sync = await screen.findByRole('button', { name: 'Sync and keep editing' });
	expect(saveButton().disabled).toBe(true);
	fireEvent.click(sync);
	await waitFor(() => expect(saveButton().disabled).toBe(false));
	expect(screen.getByRole<HTMLInputElement>('radio', { name: 'Dark' }).checked).toBe(true);
	expect(screen.getByRole<HTMLInputElement>('radio', { name: 'Solid color' }).checked).toBe(true);
	fireEvent.click(saveButton());
	await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(4));
	await screen.findByText('Public page appearance saved.');
	expect(fetchMock).toHaveBeenNthCalledWith(4, '/api/v1/admin/public-page', expect.objectContaining({
		method: 'PUT',
		headers: expect.objectContaining({ 'If-Match': '"second"' }),
		body: JSON.stringify(merged)
	}));
}, 15000);

it('explains an unavailable deployment and fetches again only when retried', async () => {
	fetchMock
		.mockResolvedValueOnce(new Response(JSON.stringify({ code: 'public_page_unavailable' }), { status: 503 }))
		.mockResolvedValueOnce(appearance(initial, '"first"'));
	mount();
	await screen.findByText('This deployment has not enabled public page management or cannot access the publication directory.');
	expect(screen.queryByRole('radio')).toBeNull();
	expect(fetchMock).toHaveBeenCalledTimes(1);
	fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
	await screen.findByRole('radio', { name: 'Aurora' });
	expect(fetchMock).toHaveBeenCalledTimes(2);
});

it('keeps the settings and their API hidden from non-administrators', () => {
	session.snapshot = { status: 'authenticated', user: { id: 'member', platformRole: 'member' } };
	mount();
	expect(screen.queryByRole('region', { name: 'Public page appearance' })).toBeNull();
	expect(fetchMock).not.toHaveBeenCalled();
});
