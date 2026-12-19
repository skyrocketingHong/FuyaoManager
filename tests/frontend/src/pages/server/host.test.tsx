// @vitest-environment jsdom
import { afterEach, it, expect, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { App, ConfigProvider } from 'antd';
import { MemoryRouter } from 'react-router-dom';
import { setLocale } from '../../../../../frontend/src/lib/i18n';
import ServerPage from '../../../../../frontend/src/pages/server/ServerPage';

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

it('presents shared storage and real zero values and marks the last successful sample on refresh failure', async () => {
	setLocale('en-US');
	const sample = {
		sampledAt: '2026-01-01T00:00:00Z',
		platform: 'linux',
		architecture: 'amd64',
		logicalCPUs: 4,
		maxProcs: 2,
		goVersion: 'go1.27',
		goroutines: 24,
		heapBytes: 0,
		processUptime: 20,
		uptime: 6000,
		memoryTotal: 4096,
		memoryAvailable: 0,
		swapTotal: 0,
		disks: [
			{
				roles: ['system', 'builds', 'releases'],
				total: 100000,
				used: 95000,
				available: 5000,
				files: 1000,
				freeFiles: 12
			}
		],
		networks: [{ name: 'eth0', received: 0, sent: 22, receiveRate: 0 }]
	};
	const fetch = vi
		.fn()
		.mockResolvedValueOnce(Response.json(sample))
		.mockResolvedValueOnce(Response.json({ code: 'internal_error' }, { status: 503 }));
	vi.stubGlobal('fetch', fetch);
	render(
		<ConfigProvider theme={{ token: { motion: false } }}>
			<App>
				<MemoryRouter>
					<ServerPage />
				</MemoryRouter>
			</App>
		</ConfigProvider>
	);
	await screen.findByText('Less than 10% available');
	expect(screen.getByText('Less than 10% of inodes free')).toBeTruthy();
	expect(screen.getByText('Builds').closest('tr')).toBe(screen.getByText('Sites').closest('tr'));
	expect(screen.getByText('0 B/s')).toBeTruthy();
	expect(screen.getByText('Swap disabled')).toBeTruthy();
	fireEvent.click(screen.getByRole('switch'));
	fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
	await screen.findByText('Refresh failed. Showing the last sample.');
	expect(screen.getByText('eth0')).toBeTruthy();
	expect(fetch).toHaveBeenCalledTimes(2);
});

it('reviews exact Docker image IDs and sends one conditional deletion after confirmation', async () => {
	setLocale('en-US');
	const old = 'sha256:' + 'd'.repeat(64);
	const active = 'sha256:' + 'e'.repeat(64);
	const rows = [
		{ id: old, label: 'sample/app:old', bytes: 512 },
		{ id: active, label: 'sample/app:active', bytes: 768, protected: 'container' }
	];
	const receipt={startedAt:'2026-01-02T00:00:01Z',completedAt:'2026-01-02T00:00:02Z',selected:[old],removed:[old],failed:[]};
	let removed=false;
	const calls=vi.fn(async (url: string, options: RequestInit) => {
		expect(url).toBe('/api/v1/admin/server/storage/images');
		if (options.method==='POST') {
			expect(options.headers).toMatchObject({'If-Match':'"storage-1"'});
			expect(options.body).toEqual(JSON.stringify({ids:[old]}));
			removed=true;
		}
		return Response.json({enabled:true, items:removed ? rows.slice(1) : rows, last:removed ? receipt : undefined},
			{headers:{ETag:removed ? '"storage-2"' : '"storage-1"'}});
	});
	vi.stubGlobal('fetch',calls);
	render(<ConfigProvider theme={{token:{motion:false}}}><App><MemoryRouter initialEntries={['/server?tab=images']}><ServerPage /></MemoryRouter></App></ConfigProvider>);
	const enabled=await screen.findByLabelText('sample/app:old');
	expect((screen.getByLabelText('sample/app:active') as HTMLInputElement).disabled).toBe(true);
	fireEvent.click(enabled);
	fireEvent.click(screen.getByRole('button',{name:'Delete permanently'}));
	const dialog=await screen.findByRole('dialog');
	expect(dialog.textContent).toContain(old);
	expect(dialog.textContent).not.toContain(active);
	expect(removed).toBe(false);
	fireEvent.click(within(dialog).getByRole('button',{name:'Delete permanently'}));
	await screen.findByText('1 deleted, 0 retained, 1 selected.');
	expect(calls.mock.calls.filter(([,options])=> options.method==='POST')).toHaveLength(1);
	expect(screen.queryByLabelText('sample/app:old')).toBeNull();
},15000);
