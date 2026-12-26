// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { App as AntApp } from 'antd';
import { ApiError } from '../../../../../frontend/src/lib/api/client';
import * as content from '../../../../../frontend/src/lib/api/content';
import { setLocale } from '../../../../../frontend/src/lib/i18n/index';
import AMapSettings from '../../../../../frontend/src/pages/integrations/AMapSettings';

// The snapshot object must stay stable between calls: a fresh object every
// time sends useSyncExternalStore into an endless redraw.
const sessionState = vi.hoisted(() => ({ snapshot: {} as object }));
const signedIn = (id: string, platformRole: string) => {
	sessionState.snapshot = { status: 'authenticated', user: { id, platformRole }, platformInitialized: true };
};
vi.mock('../../../../../frontend/src/lib/session/index', () => ({
	subscribeSession: () => () => undefined,
	sessionSnapshot: () => sessionState.snapshot,
	loadSession: vi.fn()
}));
vi.mock('../../../../../frontend/src/lib/api/content', async (original) => ({
	...(await original<typeof content>()),
	getPlatformAMap: vi.fn(),
	putPlatformAMap: vi.fn()
}));

const stored = {
	browserKey: 'platform-key',
	serviceHost: 'https://maps.fixture.invalid/_AMapService',
	amapSecurityCodeSet: true,
	digest: 'sha256:stored'
};
function mount() {
	return render(
		<RouterProvider router={createMemoryRouter([{
			path: '/', element: <AntApp><AMapSettings /></AntApp>
		}])} />
	);
}
beforeEach(() => {
	vi.clearAllMocks();
	localStorage.clear();
	setLocale('en-US');
	signedIn('admin', 'admin');
	vi.mocked(content.getPlatformAMap).mockResolvedValue({ data: stored, etag: '"sha256:stored"' });
});
afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
});

it('shows the stored platform keys to administrators and saves only what changed', async () => {
	mount();
	const browserKey = await screen.findByLabelText('AMap browser key');
	expect((browserKey as HTMLInputElement).value).toBe('platform-key');
	expect((screen.getByLabelText('AMap service host') as HTMLInputElement).value).toBe(
		'https://maps.fixture.invalid/_AMapService'
	);
	// The code is write-only: the field stays empty and only reports that one is stored.
	expect((screen.getByLabelText(/Security code/) as HTMLInputElement).value).toBe('');
	expect(screen.getByText('Set')).toBeTruthy();
	expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true);

	fireEvent.change(browserKey, { target: { value: 'rotated-key' } });
	vi.mocked(content.putPlatformAMap).mockResolvedValue({ ...stored, browserKey: 'rotated-key', digest: 'sha256:saved' });
	fireEvent.click(screen.getByRole('button', { name: 'Save' }));
	await waitFor(() => expect(content.putPlatformAMap).toHaveBeenCalledTimes(1));
	expect(vi.mocked(content.putPlatformAMap).mock.calls[0]).toEqual([
		{ browserKey: 'rotated-key', serviceHost: 'https://maps.fixture.invalid/_AMapService' },
		'"sha256:stored"'
	]);
	// While the loading icon leaves, its image label joins the button name.
	await waitFor(() => expect((screen.getByRole('button', { name: /Save/ }) as HTMLButtonElement).disabled).toBe(true));
	await screen.findByText('Map service configuration saved.');
});

it('sends the security code only when one was typed', async () => {
	mount();
	const code = await screen.findByLabelText(/Security code/);
	fireEvent.change(code, { target: { value: 'replacement-code' } });
	vi.mocked(content.putPlatformAMap).mockResolvedValue({ ...stored, digest: 'sha256:saved' });
	fireEvent.click(screen.getByRole('button', { name: 'Save' }));
	await waitFor(() => expect(content.putPlatformAMap).toHaveBeenCalledTimes(1));
	expect(vi.mocked(content.putPlatformAMap).mock.calls[0][0]).toEqual({
		browserKey: 'platform-key',
		serviceHost: 'https://maps.fixture.invalid/_AMapService',
		securityCode: 'replacement-code'
	});
	await waitFor(() => expect((screen.getByLabelText(/Security code/) as HTMLInputElement).value).toBe(''));
});

it('requests map access when an administrator opens the saved configuration preview', async () => {
	const request = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ ticket: 'preview-ticket', expiresIn: 3600 }));
	mount();
	const preview = await screen.findByRole('button', { name: 'Test saved configuration' });
	expect(request).not.toHaveBeenCalled();
	fireEvent.click(preview);
	const frame = await screen.findByTitle<HTMLIFrameElement>('Test map');
	expect(frame.getAttribute('src')).toBe('/_amap/frame.html');
	expect(request).toHaveBeenCalledExactlyOnceWith('/_AMapService/frame-ticket', expect.objectContaining({ method: 'POST' }));
});

it('keeps the form and offers a refresh when the keys changed on the server', async () => {
	mount();
	const browserKey = await screen.findByLabelText('AMap browser key');
	fireEvent.change(browserKey, { target: { value: 'mine' } });
	vi.mocked(content.putPlatformAMap).mockRejectedValue(new ApiError(412, 'precondition_failed', '', null));
	fireEvent.click(screen.getByRole('button', { name: 'Save' }));
	await screen.findByText('The settings changed on the server after you loaded them. Your edits are still in the form.');
	expect((browserKey as HTMLInputElement).value).toBe('mine');
	fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
	await waitFor(() => expect(content.getPlatformAMap).toHaveBeenCalledTimes(2));
	await waitFor(() => expect((screen.getByLabelText('AMap browser key') as HTMLInputElement).value).toBe('platform-key'));
});

it('explains a missing platform site configuration instead of offering a save', async () => {
	vi.mocked(content.getPlatformAMap).mockRejectedValue(new ApiError(404, 'not_found', '', null));
	mount();
	await screen.findByText('The platform content library has no site configuration yet, so map keys cannot be saved.');
	expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
	expect(within(document.body).queryByLabelText('AMap browser key')).toBeNull();
});

it('stays hidden for accounts without the platform administrator role', async () => {
	signedIn('member', 'member');
	mount();
	await waitFor(() => expect(content.getPlatformAMap).not.toHaveBeenCalled());
	expect(document.body.textContent).not.toContain('Map service');
});
