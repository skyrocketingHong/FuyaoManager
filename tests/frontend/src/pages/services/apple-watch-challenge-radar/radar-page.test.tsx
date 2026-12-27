// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { App as AntApp, ConfigProvider } from 'antd';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { PageHeaderProvider, usePageHeaderContent } from 'manager-ui/forms';
import { setLocale } from '../../../../../../frontend/src/lib/i18n/index';
import { eventPeriod, parseRadarCalendar } from '../../../../../../frontend/src/pages/services/apple-watch-challenge-radar/radarCalendar';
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

it('previews published challenges, preserves the ICS source and reloads the selected log source', async () => {
	const contents = [
		'BEGIN:VCALENDAR',
		'VERSION:2.0',
		'BEGIN:VEVENT',
		'UID:challenge-1@example',
		'DTSTART;VALUE=DATE:20261101',
		'DTEND;VALUE=DATE:20261102',
		'SUMMARY:One-day challenge',
		'END:VEVENT',
		'BEGIN:VEVENT',
		'UID:challenge-2@example',
		'DTSTART;VALUE=DATE:20261230',
		'DTEND;VALUE=DATE:20270102',
		'SUMMARY:Winter challenge\\, part 2',
		'DESCRIPTION:Complete a workout\\n<img ',
		' alt="preview remains text">\\;',
		'BEGIN:VALARM',
		'DESCRIPTION:Alarm text',
		'END:VALARM',
		'END:VEVENT',
		'END:VCALENDAR',
		''
	].join('\r\n');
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
	const challenge = await screen.findByText('Winter challenge, part 2');
	const row = challenge.closest('tr')!;
	expect(row.textContent).toContain('2026-12-30 – 2027-01-01');
	expect(screen.getByText('2026-11-01').closest('time')?.getAttribute('datetime')).toBe('2026-11-01');
	fireEvent.click(within(row).getByRole('button', button('Expand row')));
	const description = await screen.findByText(/Complete a workout/, { selector: 'p' });
	expect(description.textContent).toBe('Complete a workout\n<img alt="preview remains text">;');
	expect(description.querySelector('img')).toBeNull();
	expect(screen.queryByText('Alarm text')).toBeNull();
	expect(screen.getByRole('button', button('Download ICS'))).toBeTruthy();
	const showSource = screen.getByText('View ICS source');
	const sourceDisclosure = showSource.closest('details');
	expect(sourceDisclosure?.hasAttribute('open')).toBe(false);
	fireEvent.click(showSource);
	expect(sourceDisclosure?.hasAttribute('open')).toBe(true);
	const source = screen.getByRole('region', { name: `Contents of ${filename}` });
	expect(source.textContent).toBe(contents);
	expect(source.querySelector('img')).toBeNull();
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

it.each([
	['BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n', 'No challenges in this calendar.'],
	['BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nEND:VCALENDAR\r\n', 'Could not read the challenges in this calendar.']
])('keeps the source available when a calendar has no displayable events', async (text, status) => {
	const filename = 'upcoming.ics';
	request.mockImplementation(async (input) => {
		if (input === endpoint) return Response.json(staged);
		if (input === `${endpoint}/files?path=${filename}`) {
			return Response.json({ path: filename, entries: [], text });
		}
		throw new Error(`Unexpected request ${input}`);
	});
	mount(`?tab=files&path=${filename}`);
	await screen.findByText(status);
	fireEvent.click(screen.getByText('View ICS source'));
	expect((await screen.findByRole('region', { name: `Contents of ${filename}` })).textContent).toBe(text);
});

it('navigates an authenticated month, includes the last event day and filters by title', async () => {
	const file = 'all.ics';
	const calendar = [
		'BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'UID:a', 'DTSTART;VALUE=DATE:20261230',
		'DTEND;VALUE=DATE:20270102', 'SUMMARY:Winter challenge',
		'DESCRIPTION:挑战：Winter\\n适用地区：仅限中国（CN）\\n\\nApple 原始规则：\\nworkout.type == 57\\n\\n挑战标识：a',
		'END:VEVENT', 'BEGIN:VEVENT', 'UID:b', 'DTSTART;VALUE=DATE:20270102',
		'SUMMARY:Second day', 'END:VEVENT', 'END:VCALENDAR'
	].join('\r\n');
	request.mockImplementation(async (input) => {
		if (input === endpoint) return Response.json(staged);
		if (input === `${endpoint}/files?path=${file}`) return Response.json({ path: file, entries: [], text: calendar });
		throw new Error(`Unexpected request ${input}`);
	});
	const router = mount(`?tab=files&path=${file}&view=month&date=2027-01-01`);
	await screen.findByText('Winter challenge');
	expect(screen.queryByText('Second day')).toBeNull();
	expect(screen.getByRole('combobox', { name: 'Region' })).toBeTruthy();
	expect(screen.getByRole('combobox', { name: 'Workout type in rule' })).toBeTruthy();
	fireEvent.click(screen.getByLabelText('2027-01-02 · 1 challenge'));
	await screen.findByText('Second day');
	expect(screen.queryByText('Winter challenge')).toBeNull();
	expect(router.state.location.search).toContain('date=2027-01-02');
	fireEvent.click(screen.getByRole('button', button('Previous month')));
	await screen.findByText('No matching challenges.');
	expect(router.state.location.search).toContain('date=2026-12-02');
	fireEvent.click(screen.getByRole('radio', { name: 'List' }));
	await screen.findByText('Second day');
	fireEvent.change(screen.getByLabelText('Search challenges'), { target: { value: 'WINTER' } });
	expect(screen.getByText('Winter challenge')).toBeTruthy();
	expect(screen.queryByText('Second day')).toBeNull();
	expect(request.mock.calls.every(([path]) => path === endpoint || path === `${endpoint}/files?path=${file}`)).toBe(true);
}, 15000);

it('uses inclusive UTC dates and does not derive eligibility from prose', () => {
	const [event] = parseRadarCalendar([
		'BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'UID:test', 'DTSTART;VALUE=DATE:20261231',
		'DTEND;VALUE=DATE:20270102', 'SUMMARY:US walking',
		'DESCRIPTION:workout.type == 52\\n适用地区：全球', 'END:VEVENT', 'END:VCALENDAR'
	].join('\r\n'))!;
	expect(event.region).toBeUndefined();
	expect(event.workouts).toEqual([]);
	expect(eventPeriod(event, '2026-12-30')).toBe('upcoming');
	expect(eventPeriod(event, '2026-12-31')).toBe('ongoing');
	expect(eventPeriod(event, '2027-01-01')).toBe('ongoing');
	expect(eventPeriod(event, '2027-01-02')).toBe('ended');
});
