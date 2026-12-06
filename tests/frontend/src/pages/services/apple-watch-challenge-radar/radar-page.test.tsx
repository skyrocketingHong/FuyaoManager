// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { App as AntApp, ConfigProvider } from 'antd';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { PageHeaderProvider, usePageHeaderContent } from '../../../../../../frontend/src/components/PageHeader';
import { setLocale } from '../../../../../../frontend/src/lib/i18n/index';
import RadarServicePage from '../../../../../../frontend/src/pages/services/apple-watch-challenge-radar/RadarServicePage';

const path = '/services/apple-watch-challenge-radar';
const endpoint = `/api/v1/admin${path}`;
const NativeRequest = globalThis.Request;
const request = vi.fn<typeof fetch>();
const staged = {
	configured: true,
	state: 'not_deployed',
	deployment: 'idle',
	stagedImage: 'ghcr.io/example/radar@sha256:' + 'a'.repeat(64)
};

function Header() {
	const header = usePageHeaderContent();
	return <header>{header?.content}{header?.actions}</header>;
}

function mount(search = '') {
	const router = createMemoryRouter([{
		path,
		element: (
			<ConfigProvider theme={{ token: { motion: false } }}>
				<AntApp>
					<PageHeaderProvider scope="radar">
						<Header />
						<RadarServicePage />
					</PageHeaderProvider>
				</AntApp>
			</ConfigProvider>
		)
	}], { initialEntries: [path + search] });
	render(<RouterProvider router={router} />);
	return router;
}

function button(label: string) {
	return { name: (name: string) => name.replace(/\s/g, '') === label.replace(/\s/g, '') };
}

beforeEach(() => {
	vi.stubEnv('NODE_ENV', 'development');
	vi.stubGlobal('Request', class extends NativeRequest {
		constructor(input: RequestInfo | URL, init?: RequestInit) {
			super(input, { ...init, signal: undefined });
		}
	});
	vi.stubGlobal('fetch', request);
	setLocale('en-US');
});

afterEach(() => {
	cleanup();
	vi.unstubAllEnvs();
	vi.unstubAllGlobals();
	request.mockReset();
});

it('retries a failed status read, queues one deployment and verifies its result', async () => {
	const pending = { ...staged, operation: 'deploy', deployment: 'running' };
	let accepted = false;
	let postReads = 0;
	request.mockImplementationOnce(async () => Response.json({ code: 'radar_unavailable' }, { status: 503 }));
	request.mockImplementation(async (input) => {
		if (input === `${endpoint}/actions`) {
			accepted = true;
			return Response.json(pending, { status: 202 });
		}
		if (input !== endpoint) throw new Error(`Unexpected request ${input}`);
		if (!accepted) return Response.json(staged);
		if (postReads++ === 0) return Response.json(pending);
		return Response.json({ configured: true, state: 'running', image: staged.stagedImage, deployment: 'succeeded' });
	});
	mount();
	await screen.findByText('The Radar service is temporarily unavailable.');
	fireEvent.click(screen.getByRole('button', button('Retry')));
	fireEvent.click(await screen.findByRole('button', button('Deploy staged image')));
	const dialog = await screen.findByRole('dialog', { name: 'Deploy Apple Watch Radar?' });
	expect(accepted).toBe(false);
	fireEvent.click(within(dialog).getByRole('button', button('Deploy staged image')));
	await screen.findByText('Deploying staged image');
	expect(within(screen.getByRole('banner')).getByRole('button', button('Deploy staged image')).hasAttribute('disabled')).toBe(true);
	await screen.findByText('Succeeded', {}, { timeout: 5000 });
	expect(screen.getByText('Running')).toBeTruthy();
	const writes = request.mock.calls.filter(([url]) => url === `${endpoint}/actions`);
	expect(writes).toHaveLength(1);
	expect(writes[0]?.[1]).toMatchObject({ method: 'POST', body: '{"action":"deploy"}' });
}, 15000);

it('previews a published calendar as raw text and reloads the selected log source', async () => {
	const contents = 'BEGIN:VCALENDAR\r\nX-WR-CALNAME:<img alt="example">\r\nEND:VCALENDAR\r\n';
	const filename = 'upcoming.ics';
	request.mockImplementation(async (input) => {
		const url = new URL(String(input), 'https://manager.example');
		if (url.pathname === endpoint) return Response.json(staged);
		if (url.pathname === `${endpoint}/files`) {
			switch (url.searchParams.get('path')) {
				case '': return Response.json({ path: '', entries: [{ name: filename, path: filename, kind: 'file', size: contents.length }] });
				case filename: return Response.json({ path: filename, entries: [], text: contents });
			}
		}
		if (url.pathname === `${endpoint}/logs` && url.searchParams.get('tail') === '200') {
			const source = url.searchParams.get('source');
			return Response.json({ text: `Captured ${source} output`, truncated: source === 'deployment' });
		}
		throw new Error(`Unexpected request ${input}`);
	});
	mount('?tab=files');
	fireEvent.click(await screen.findByRole('link', { name: filename }));
	const preview = await screen.findByRole('region', { name: `Contents of ${filename}` });
	expect(preview.textContent).toBe(contents);
	expect(preview.querySelector('img')).toBeNull();
	fireEvent.click(screen.getByRole('link', { name: 'All calendar files' }));
	await screen.findByRole('link', { name: filename });
	fireEvent.click(screen.getByRole('radio', { name: 'Logs' }));
	await screen.findByText('Captured runtime output');
	fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Log source' }));
	fireEvent.click(await screen.findByText('Deployment logs', { selector: '.ant-select-item-option-content' }));
	await screen.findByText('Captured deployment output');
	expect(screen.getByText('The capture limit was reached. Showing the most recent output.')).toBeTruthy();
	fireEvent.click(screen.getByRole('button', button('Refresh')));
	const deploymentReads = request.mock.calls.filter(([url]) => url === `${endpoint}/logs?source=deployment&tail=200`);
	expect(deploymentReads).toHaveLength(2);
}, 15000);
