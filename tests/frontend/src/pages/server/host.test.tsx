// @vitest-environment jsdom
import { afterEach, it, expect, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { App, ConfigProvider } from 'antd';
import { setLocale } from '../../../../../frontend/src/lib/i18n';
import ServerPage from '../../../../../frontend/src/pages/server/ServerPage';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('presents shared storage and real zero values and marks the last successful sample on refresh failure', async () => {
	setLocale('en-US');
	const sample = {
		sampledAt: '2026-01-01T00:00:00Z', platform: 'linux', architecture: 'amd64',
		logicalCPUs: 4, maxProcs: 2, goVersion: 'go1.27', goroutines: 24, heapBytes: 0,
		processUptime: 20, uptime: 6000, memoryTotal: 4096, memoryAvailable: 0, swapTotal: 0,
		disks: [{ roles: ['system', 'builds', 'releases'], total: 100000, used: 95000, available: 5000, files: 1000, freeFiles: 12 }],
		networks: [{ name: 'eth0', received: 0, sent: 22, receiveRate: 0 }]
	};
	const fetch = vi.fn().mockResolvedValueOnce(Response.json(sample))
		.mockResolvedValueOnce(Response.json({code: 'internal_error'}, {status: 503}));
	vi.stubGlobal('fetch', fetch);
	render(<ConfigProvider theme={{token:{motion:false}}}><App><ServerPage /></App></ConfigProvider>);
	await screen.findByText('Less than 10% available');
	expect(screen.getByText('Less than 10% of inodes free')).toBeTruthy();
	expect(screen.getByText('Builds').closest('tr')).toBe(screen.getByText('Sites').closest('tr'));
	expect(screen.getByText('0 B/s')).toBeTruthy();
	expect(screen.getByText('Swap disabled')).toBeTruthy();
	fireEvent.click(screen.getByRole('switch'));
	fireEvent.click(screen.getByRole('button', {name: 'Refresh'}));
	await screen.findByText('Refresh failed. Showing the last sample.');
	expect(screen.getByText('eth0')).toBeTruthy();
	expect(fetch).toHaveBeenCalledTimes(2);
});
