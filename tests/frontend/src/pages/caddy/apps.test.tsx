// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App, ConfigProvider } from 'antd';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { setLocale } from '../../../../../frontend/src/lib/i18n';
import { setCsrfToken } from '../../../../../frontend/src/lib/api/client';
import CaddyAppsPage from '../../../../../frontend/src/pages/caddy/CaddyAppsPage';

afterEach(() => {
	cleanup();
	setCsrfToken(null);
	vi.unstubAllGlobals();
});

it('binds a schema-driven change to its exact preview, discards stale previews and checks the receipt', async () => {
	setLocale('en-US');
	setCsrfToken('csrf-test');
	const endpoint = '/api/v1/admin/caddy/apps';
	const preview = 'a'.repeat(64);
	const schema = { type: 'object', properties: { grace_period: { type: 'string' } } };
	let applied = false;
	const writes: string[] = [];
	vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
		const isPreview = url === endpoint + '/validate';
		if (init.method !== 'GET') {
			const headers = init.headers as Record<string, string>;
			expect(headers['If-Match']).toBe('"apps-current"');
			expect(headers['X-CSRF-Token']).toBe('csrf-test');
			const body = JSON.parse(init.body as string);
			writes.push(init.method!);
			expect(body.name).toBe('http');
			if (init.method === 'PUT') {
				expect(body.preview).toBe(preview);
				expect(JSON.parse(body.json)).toEqual({ grace_period: '8s' });
				applied = true;
			}
		}
		const value = applied
			? '{"grace_period":"8s"}'
			: isPreview
				? JSON.parse(init.body as string).json
				: '{}';
		return Response.json(
			{
				durable: true,
				sections: [{ name: 'http', schema, json: value, effective: value }],
				preview: isPreview ? preview : undefined,
				lastApplied: applied ? preview : undefined
			},
			{ headers: { ETag: applied ? '"apps-next"' : '"apps-current"' } }
		);
	});
	const router = createMemoryRouter([{ path: '/caddy', element: <CaddyAppsPage /> }], {
		initialEntries: ['/caddy']
	});
	render(
		<ConfigProvider theme={{ token: { motion: false } }}>
			<App>
				<RouterProvider router={router} />
			</App>
		</ConfigProvider>
	);
	const field = await screen.findByLabelText('grace_period');
	fireEvent.change(field, { target: { value: '7s' } });
	fireEvent.click(screen.getByRole('button', { name: /Validate/ }));
	await screen.findByText('Validated settings');
	fireEvent.change(field, { target: { value: '8s' } });
	expect(screen.queryByText('Validated settings')).toBeNull();
	fireEvent.click(screen.getByRole('button', { name: /Validate/ }));
	fireEvent.click(await screen.findByRole('button', { name: 'Apply configuration' }));
	const dialog = await screen.findByRole('dialog');
	expect(applied).toBe(false);
	fireEvent.click(within(dialog).getByRole('button', { name: 'Apply configuration' }));
	await waitFor(() => expect(screen.getByText(preview)).toBeTruthy());
	expect(writes).toEqual(['POST', 'POST', 'PUT']);
}, 15000);
