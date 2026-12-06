// @vitest-environment jsdom
import { describe, expect, it, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import {
	render,
	screen,
	act,
	waitFor,
	cleanup,
	fireEvent,
	isInaccessible
} from '@testing-library/react';
import { MemoryRouter, Route, Routes, useNavigate, useLocation, useParams } from 'react-router-dom';
import { App as AntApp, ConfigProvider } from 'antd';
import { ApiError, bumpAuthGeneration } from '../../../../../../../frontend/src/lib/api/client';
import { PageHeaderProvider, usePageHeaderContent } from '../../../../../../../frontend/src/components/PageHeader';
import SiteBoundary from '../../../../../../../frontend/src/components/layout/SiteBoundary';
import SiteDeploymentPage from '../../../../../../../frontend/src/pages/sites/[siteId]/releases/SiteDeploymentPage';
import type { BuildTask, Site } from '../../../../../../../frontend/src/lib/api/management';
import { setLocale } from '../../../../../../../frontend/src/lib/i18n/index';
import zh from '../../../../../../../frontend/src/lib/i18n/locales/zh-CN.json';

vi.mock('../../../../../../../frontend/src/lib/api/management', async (importOriginal) => {
	const actual = await importOriginal<typeof import('../../../../../../../frontend/src/lib/api/management')>();
	return {
		...actual,
		getSite: vi.fn(),
		listBuilds: vi.fn(),
		listReleases: vi.fn(),
		getCurrentRelease: vi.fn(),
		createBuild: vi.fn(),
		createPreviewLink: vi.fn(),
		closePreviewLink: vi.fn()
	};
});

import {
	createBuild,
	createPreviewLink,
	closePreviewLink,
	getCurrentRelease,
	getSite,
	listBuilds,
	listReleases
} from '../../../../../../../frontend/src/lib/api/management';

const SITE_A = '11111111-1111-1111-1111-111111111111';
const SITE_B = '22222222-2222-2222-2222-222222222222';

const site = (id: string, name: string): Site => ({
	siteId: id,
	slug: name.toLowerCase(),
	visibility: 'private',
	provisionState: 'ready',
	name,
	description: '',
	defaultLocale: 'zh-CN',
	role: 'owner',
	workspace: { themeSelectable: true, themeEnabled: true, buildable: true, deployable: true, hasCaddy: false },
	settingsRevision: 1,
	createdAt: '2026-01-01T00:00:00Z',
	updatedAt: '2026-01-01T00:00:00Z'
});

const build = (siteId: string, id: string, previewActive = false): BuildTask => ({
	id,
	siteId,
	status: 'succeeded',
	requestedBy: siteId,
	theme: { themeId: 'fuyao-homepage', version: '27.1.1', manifestDigest: 'a'.repeat(64) },
	themeConfig: {},
	siteSettings: { site: { name: 'n', description: '', defaultLocale: 'zh-CN' } },
	siteSettingsRevision: 1,
	themeSelectionRevision: 1,
	failure: null,
	inputDigests: null,
	createdAt: '2026-01-01T00:00:00Z',
	startedAt: null,
	finishedAt: null,
	sourceDigest: null,
	sourceFileCount: null,
	previewActive
});

beforeAll(() => {
	if (!window.matchMedia) {
		Object.defineProperty(window, 'matchMedia', {
			writable: true,
			value: (query: string) => ({
				matches: false,
				media: query,
				onchange: null,
				addListener: () => undefined,
				removeListener: () => undefined,
				addEventListener: () => undefined,
				removeEventListener: () => undefined,
				dispatchEvent: () => false
			})
		});
	}
});

// Navigation bridge: MemoryRouter's initialEntries only apply at mount, so
// route switches go through a real navigate() call.
let navigateRef: ((to: string) => void) | null = null;
let latestSearch = '';
function NavBridge() {
	latestSearch = useLocation().search;
	navigateRef = useNavigate();
	return null;
}

function Header() {
	const header = usePageHeaderContent();
	return <header>{header?.leading}{header?.content}{header?.actions}</header>;
}

function DeploymentRoute() {
	const { siteId = '' } = useParams();
	return (
		<PageHeaderProvider scope={siteId}>
			<Header />
			<SiteBoundary><SiteDeploymentPage /></SiteBoundary>
		</PageHeaderProvider>
	);
}

function mountAt(initialSite: string, search = '') {
	return render(
		<ConfigProvider theme={{ token: { motion: false } }}>
			<AntApp>
				<MemoryRouter initialEntries={[`/sites/${initialSite}/builds${search}`]}>
					<NavBridge />
					<Routes>
						<Route path="/sites/:siteId/builds" element={<DeploymentRoute />} />
						<Route path="/login" element={<div>login</div>} />
					</Routes>
				</MemoryRouter>
			</AntApp>
		</ConfigProvider>
	);
}

beforeEach(() => {
	setLocale('zh-CN');
	vi.mocked(getSite).mockReset();
	vi.mocked(listBuilds).mockReset();
	vi.mocked(listReleases).mockReset().mockResolvedValue([]);
	vi.mocked(getCurrentRelease).mockReset().mockRejectedValue(new ApiError(404, 'no_live_release', '', null));
	vi.mocked(createBuild).mockReset();
	vi.mocked(createPreviewLink).mockReset();
	vi.mocked(closePreviewLink).mockReset();
	navigateRef = null;
});

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
});

/** antd inserts a space between two-CJK-character button labels. */
function findButton(label: string): HTMLButtonElement {
	const button = matchingButtons(label)[0];
	if (!(button instanceof HTMLButtonElement)) throw new Error(`button ${label} missing`);
	return button;
}

// Filter native button text before computing visibility. Scanning every
// role repeatedly forces jsdom to recascade all antd styles for each node.
function matchingButtons(label: string): HTMLButtonElement[] {
	return Array.from(
		document.querySelectorAll<HTMLButtonElement>('button:not([role]), button[role="button"]')
	)
		.filter((button) => (button.textContent ?? '').replace(/\s/g, '') === label)
		.filter((button) => !isInaccessible(button));
}

/** The index-th button with this label, for row-scoped assertions. */
function findButtonNth(label: string, index: number): HTMLButtonElement {
	const list = matchingButtons(label);
	const button = list[index];
	if (!(button instanceof HTMLButtonElement)) throw new Error(`button ${label} #${index} missing`);
	return button;
}

interface FakeWindow {
	opener: unknown;
	closed: boolean;
	close: ReturnType<typeof vi.fn>;
	focus: ReturnType<typeof vi.fn>;
	location: { href: string };
}

function fakeWindow(): FakeWindow {
	const popup = {
		opener: window,
		closed: false,
		close: vi.fn(() => { popup.closed = true; }),
		focus: vi.fn(),
		location: { href: '' }
	};
	return popup;
}

function stubOpen(win: FakeWindow | null) {
	return vi.spyOn(window, 'open').mockReturnValue(win as unknown as Window);
}

const previewLink = (url: string) => ({ url, expiresAt: '2026-01-01T01:00:00Z' });

/** Confirms one antd Popconfirm opened from the index-th button with this label. */
async function confirmPopconfirm(label: string, index = 0) {
	await act(async () => {
		fireEvent.click(findButtonNth(label, index));
	});
	const ok = await waitFor(() => {
		// New popovers append at the end of body; pick the newest OK so a
		// still-mounted previous popover cannot swallow the click.
		const list = matchingButtons('OK');
		const button = list[list.length - 1];
		if (!button) throw new Error('Popconfirm OK button missing');
		return button;
	});
	await act(async () => {
		fireEvent.click(ok);
	});
}

describe('Deployment activity stale responses', () => {
	it('a late response for site A never overwrites site B after a route switch', async () => {
		const pending = new Map<string, (v: BuildTask[]) => void>();
		vi.mocked(listBuilds).mockImplementation(
			(siteId: string) =>
				new Promise((resolve) => {
					if (siteId === SITE_A) pending.set(siteId, resolve);
					else resolve([build(siteId, 'bbbbbbbb-build-b')]);
				})
		);
		vi.mocked(getSite).mockImplementation(async (siteId: string) =>
			site(siteId, siteId === SITE_A ? 'SiteA' : 'SiteB')
		);

		mountAt(SITE_A);
		await waitFor(() => expect(pending.has(SITE_A)).toBe(true));
		// Switch to site B before A's listBuilds resolves.
		await act(async () => {
			navigateRef?.(`/sites/${SITE_B}/builds`);
		});
		await waitFor(() => {
			expect(screen.getByText('bbbbbbbb')).toBeDefined();
		});

		// Site A's response finally arrives — very late.
		await act(async () => {
			pending.get(SITE_A)!([build(SITE_A, 'aaaaaaaa-build-a')]);
		});

		// Site B's list is untouched.
		expect(screen.getByText('bbbbbbbb')).toBeDefined();
		expect(screen.queryByText('aaaaaaaa')).toBeNull();
	});

	it('stops applying responses after unmount', async () => {
		vi.mocked(getSite).mockResolvedValue(site(SITE_A, 'SiteA'));
		let resolveList!: (v: BuildTask[]) => void;
		vi.mocked(listBuilds).mockImplementationOnce(
			() => new Promise((resolve) => (resolveList = resolve))
		);
		const view = mountAt(SITE_A);
		await waitFor(() => expect(listBuilds).toHaveBeenCalledWith(SITE_A, expect.any(AbortSignal)));
		view.unmount();
		expect(vi.mocked(listBuilds).mock.calls[0]?.[1]?.aborted).toBe(true);
		// The response lands after unmount; nothing may throw into React.
		await act(async () => {
			resolveList([build(SITE_A, 'ghost-build')]);
		});
		expect(document.body.textContent ?? '').not.toContain('ghost');
	});
});

describe('Deployment activity preview windows', () => {
	it('offers no close action for a preview that is neither running nor being opened', async () => {
		vi.mocked(getSite).mockResolvedValue(site(SITE_A, 'Site A'));
		vi.mocked(listBuilds).mockResolvedValue([build(SITE_A, 'inactive')]);
		mountAt(SITE_A);
		await waitFor(() => expect(findButton(zh['builds.preview'])).toBeDefined());
		expect(matchingButtons(zh['builds.previewClose'])).toHaveLength(0);
		expect(closePreviewLink).not.toHaveBeenCalled();
	});
	it('does not issue another link while the close request is pending', async () => {
		vi.mocked(getSite).mockResolvedValue(site(SITE_A, 'Site A'));
		vi.mocked(listBuilds).mockResolvedValue([build(SITE_A, 'closing', true)]);
		let resolveClose!: () => void;
		vi.mocked(closePreviewLink).mockReturnValue(
			new Promise((resolve) => {
				resolveClose = resolve;
			})
		);
		const open = stubOpen(fakeWindow());
		mountAt(SITE_A);
		await waitFor(() => findButton(zh['builds.previewClose']));
		await confirmPopconfirm(zh['builds.previewClose']);
		await waitFor(() => expect(closePreviewLink).toHaveBeenCalledTimes(1));
		const preview = findButton(zh['builds.preview']);
		expect(preview.disabled).toBe(true);
		fireEvent.click(preview);
		expect(open).not.toHaveBeenCalled();
		expect(createPreviewLink).not.toHaveBeenCalled();
		await act(async () => {
			resolveClose();
		});
	});
	it('never navigates a pending popup when close wins before its link response', async () => {
		vi.mocked(getSite).mockResolvedValue(site(SITE_A, 'Site A'));
		vi.mocked(listBuilds).mockResolvedValue([build(SITE_A, 'pending-close')]);
		let resolveLink!: (value: ReturnType<typeof previewLink>) => void;
		vi.mocked(createPreviewLink).mockReturnValue(
			new Promise((resolve) => {
				resolveLink = resolve;
			})
		);
		vi.mocked(closePreviewLink).mockResolvedValue(undefined);
		const win = fakeWindow();
		stubOpen(win);
		mountAt(SITE_A);
		fireEvent.click(await waitFor(() => findButton(zh['builds.preview'])));
		await waitFor(() => expect(createPreviewLink).toHaveBeenCalledTimes(1));
		await confirmPopconfirm(zh['builds.previewClose']);
		await waitFor(() => expect(closePreviewLink).toHaveBeenCalledWith(SITE_A, 'pending-close'));
		await act(async () => {
			resolveLink(previewLink('http://127.0.0.1:49203/__preview__/late'));
		});
		expect(win.location.href).toBe('');
		expect(win.close).toHaveBeenCalledTimes(1);
	});
	it('opens the blank window synchronously, severs the opener, navigates, and refreshes', async () => {
		vi.mocked(getSite).mockResolvedValue(site(SITE_A, 'SiteA'));
		vi.mocked(listBuilds).mockResolvedValue([build(SITE_A, 'b1-open-1')]);
		vi.mocked(createPreviewLink).mockResolvedValue(
			previewLink('http://127.0.0.1:49200/__preview__/tok1')
		);
		const win = fakeWindow();
		stubOpen(win);
		mountAt(SITE_A);
		await waitFor(() => expect(findButton(zh['builds.preview'] as string)).toBeDefined());

		await act(async () => {
			fireEvent.click(findButton(zh['builds.preview'] as string));
		});
		await waitFor(() => expect(win.location.href).toBe('http://127.0.0.1:49200/__preview__/tok1'));

		expect(vi.mocked(createPreviewLink)).toHaveBeenCalledWith(SITE_A, 'b1-open-1');
		expect(win.opener).toBeNull();
		// The live state was refreshed after opening.
		expect(vi.mocked(listBuilds).mock.calls.length).toBeGreaterThan(1);
	});

	it('reports feedback and issues nothing when the popup is blocked', async () => {
		vi.mocked(getSite).mockResolvedValue(site(SITE_A, 'SiteA'));
		vi.mocked(listBuilds).mockResolvedValue([build(SITE_A, 'b1-blocked')]);
		stubOpen(null);
		mountAt(SITE_A);
		await waitFor(() => expect(findButton(zh['builds.preview'] as string)).toBeDefined());

		await act(async () => {
			fireEvent.click(findButton(zh['builds.preview'] as string));
		});
		await waitFor(() =>
			expect(screen.getByText(zh['builds.previewBlocked'] as string)).toBeDefined()
		);
		expect(vi.mocked(createPreviewLink)).not.toHaveBeenCalled();
	});

	it('issues once for repeated clicks while a link request is in flight', async () => {
		vi.mocked(getSite).mockResolvedValue(site(SITE_A, 'SiteA'));
		vi.mocked(listBuilds).mockResolvedValue([build(SITE_A, 'b1-double')]);
		let resolveLink!: (v: ReturnType<typeof previewLink>) => void;
		vi.mocked(createPreviewLink).mockImplementation(
			() => new Promise((resolve) => (resolveLink = resolve))
		);
		const win = fakeWindow();
		stubOpen(win);
		mountAt(SITE_A);
		await waitFor(() => expect(findButton(zh['builds.preview'] as string)).toBeDefined());

		await act(async () => {
			fireEvent.click(findButton(zh['builds.preview'] as string));
		});
		await act(async () => {
			fireEvent.click(findButton(zh['builds.preview'] as string));
		});
		expect(vi.mocked(createPreviewLink)).toHaveBeenCalledTimes(1);

		await act(async () => {
			resolveLink(previewLink('http://127.0.0.1:49201/__preview__/tok2'));
		});
		expect(win.location.href).toBe('http://127.0.0.1:49201/__preview__/tok2');
	});

	it('discards only its own blank window when the site switches before the link resolves', async () => {
		const pending = new Map<string, (v: ReturnType<typeof previewLink>) => void>();
		vi.mocked(getSite).mockImplementation(async (id: string) =>
			site(id, id === SITE_A ? 'SiteA' : 'SiteB')
		);
		vi.mocked(listBuilds).mockImplementation(async (id: string) => {
			if (id === SITE_A) return [build(SITE_A, 'aaaaaaaa-build-a')];
			return [build(SITE_B, 'bbbbbbbb-build-b')];
		});
		vi.mocked(createPreviewLink).mockImplementation(
			(_siteId: string, buildId: string) =>
				new Promise((resolve) => {
					pending.set(buildId, resolve);
				})
		);
		const win = fakeWindow();
		stubOpen(win);
		mountAt(SITE_A);
		await waitFor(() => expect(findButton(zh['builds.preview'] as string)).toBeDefined());

		await act(async () => {
			fireEvent.click(findButton(zh['builds.preview'] as string));
		});
		// Switch to site B while site A's link request is still in flight.
		await act(async () => {
			navigateRef?.(`/sites/${SITE_B}/builds`);
		});
		await waitFor(() => expect(screen.getByText('bbbbbbbb')).toBeDefined());

		await act(async () => {
			pending.get('aaaaaaaa-build-a')?.(previewLink('http://127.0.0.1:49202/__preview__/tok3'));
		});

		// The stale response navigated nothing and its own blank window died;
		// no navigation towards the old site's preview happened.
		expect(win.close).toHaveBeenCalled();
		expect(win.location.href).toBe('');
	});

	it('discards a pending preview when the account generation has changed', async () => {
		vi.mocked(getSite).mockResolvedValue(site(SITE_A, 'SiteA'));
		vi.mocked(listBuilds).mockResolvedValue([build(SITE_A, 'aaaaaaa-auth')]);
		let resolveLink!: (value: ReturnType<typeof previewLink>) => void;
		vi.mocked(createPreviewLink).mockReturnValue(new Promise((resolve) => { resolveLink = resolve; }));
		const popup = fakeWindow();
		stubOpen(popup);
		mountAt(SITE_A);
		fireEvent.click(await waitFor(() => findButton(zh['builds.preview'])));
		await waitFor(() => expect(createPreviewLink).toHaveBeenCalledWith(SITE_A, 'aaaaaaa-auth'));
		await act(async () => {
			bumpAuthGeneration();
			resolveLink(previewLink('http://127.0.0.1:49203/__preview__/stale'));
		});
		expect(popup.close).toHaveBeenCalledTimes(1);
		expect(popup.location.href).toBe('');
	});

	it('reuses the tracked window before and after the refreshed list marks it active', async () => {
		vi.mocked(getSite).mockResolvedValue(site(SITE_A, 'SiteA'));
		let resolveRefresh!: (value: BuildTask[]) => void;
		vi.mocked(listBuilds)
			.mockResolvedValueOnce([build(SITE_A, 'b1-active')])
			.mockReturnValueOnce(new Promise((resolve) => { resolveRefresh = resolve; }))
			.mockResolvedValue([build(SITE_A, 'b1-active', true)]);
		vi.mocked(createPreviewLink).mockResolvedValue(
			previewLink('http://127.0.0.1:49203/__preview__/tok4')
		);
		const win = fakeWindow();
		stubOpen(win);
		mountAt(SITE_A);
		await waitFor(() => expect(findButton(zh['builds.preview'] as string)).toBeDefined());

		await act(async () => {
			fireEvent.click(findButton(zh['builds.preview'] as string));
		});
		await waitFor(() => expect(win.location.href).not.toBe(''));
		await waitFor(() => expect(vi.mocked(listBuilds).mock.calls.length).toBeGreaterThan(1));

		await act(async () => {
			fireEvent.click(findButton(zh['builds.preview'] as string));
		});
		expect(win.focus).toHaveBeenCalledTimes(1);
		await act(async () => { resolveRefresh([build(SITE_A, 'b1-active', true)]); });
		await act(async () => {
			fireEvent.click(findButton(zh['builds.preview'] as string));
		});

		expect(vi.mocked(createPreviewLink)).toHaveBeenCalledTimes(1);
		expect(win.focus).toHaveBeenCalledTimes(2);
		expect(win.location.href).toBe('http://127.0.0.1:49203/__preview__/tok4');
	});

	it('closes exactly its own window on success and keeps it on failure', async () => {
		vi.mocked(getSite).mockResolvedValue(site(SITE_A, 'SiteA'));
		vi.mocked(listBuilds).mockResolvedValue([
			build(SITE_A, 'b1-close-1'),
			build(SITE_A, 'b2-close-2')
		]);
		vi.mocked(createPreviewLink)
			.mockResolvedValueOnce(previewLink('http://127.0.0.1:49204/__preview__/tokA'))
			.mockResolvedValueOnce(previewLink('http://127.0.0.1:49205/__preview__/tokB'));
		const winA = fakeWindow();
		const winB = fakeWindow();
		// The Once overrides queue before the fixed return value, so the two
		// clicks must each get an explicit target.
		const openSpy = stubOpen(null);
		openSpy.mockReturnValueOnce(winA as unknown as Window);
		openSpy.mockReturnValueOnce(winB as unknown as Window);
		mountAt(SITE_A);
		await waitFor(() => expect(findButton(zh['builds.preview'] as string)).toBeDefined());

		await act(async () => {
			fireEvent.click(findButton(zh['builds.preview'] as string));
		});
		await waitFor(() => expect(winA.location.href).not.toBe(''));
		await act(async () => {
			fireEvent.click(findButtonNth(zh['builds.preview'] as string, 1));
		});
		await waitFor(() => expect(winB.location.href).not.toBe(''));

		// Closing b1 closes winA only.
		await confirmPopconfirm(zh['builds.previewClose'] as string, 0);
		await waitFor(() => expect(winA.close).toHaveBeenCalled());
		expect(winB.close).not.toHaveBeenCalled();

		// A failed close keeps b2's window untouched. b1's close action left
		// with its preview, so b2's is the only one left.
		vi.mocked(closePreviewLink).mockRejectedValue(new ApiError(500, 'internal_error', '', null));
		await waitFor(() => expect(matchingButtons(zh['builds.previewClose'] as string)).toHaveLength(1));
		await confirmPopconfirm(zh['builds.previewClose'] as string, 0);
		await waitFor(() => expect(screen.getByText(zh['error.generic'] as string)).toBeDefined());
		expect(vi.mocked(closePreviewLink)).toHaveBeenNthCalledWith(2, SITE_A, 'b2-close-2');
		expect(winB.close).not.toHaveBeenCalled();
	}, 15000);
});

describe('Deployment activity generation guards', () => {
	it('a close landing after a site switch still closes its window and never refreshes the old site', async () => {
		vi.mocked(getSite).mockImplementation(async (id: string) =>
			site(id, id === SITE_A ? 'SiteA' : 'SiteB')
		);
		vi.mocked(listBuilds).mockImplementation(async (id: string) =>
			id === SITE_A ? [build(SITE_A, 'aaaaaaaa-build-a')] : [build(SITE_B, 'bbbbbbbb-build-b')]
		);
		vi.mocked(createPreviewLink).mockResolvedValue(
			previewLink('http://127.0.0.1:49300/__preview__/tok1')
		);
		let resolveClose!: () => void;
		vi.mocked(closePreviewLink).mockImplementation(
			() => new Promise<void>((resolve) => (resolveClose = resolve))
		);
		const win = fakeWindow();
		stubOpen(null).mockReturnValueOnce(win as unknown as Window);
		mountAt(SITE_A);
		await waitFor(() => expect(findButton(zh['builds.preview'] as string)).toBeDefined());

		await act(async () => {
			fireEvent.click(findButton(zh['builds.preview'] as string));
		});
		await waitFor(() => expect(win.location.href).not.toBe(''));

		await confirmPopconfirm(zh['builds.previewClose'] as string, 0);
		// Switch sites while the close request is in flight.
		await act(async () => {
			navigateRef?.(`/sites/${SITE_B}/builds`);
		});
		await waitFor(() => expect(screen.getByText('bbbbbbbb')).toBeDefined());
		const callsAtSwitch = vi.mocked(listBuilds).mock.calls.length;

		await act(async () => {
			resolveClose();
		});

		// The original window closed, but the late response refreshed nothing:
		// site B's list is untouched and site A's builds never appeared.
		expect(win.close).toHaveBeenCalled();
		expect(vi.mocked(closePreviewLink)).toHaveBeenCalledWith(SITE_A, 'aaaaaaaa-build-a');
		expect(screen.getByText('bbbbbbbb')).toBeDefined();
		expect(screen.queryByText('aaaaaaaa')).toBeNull();
		expect(vi.mocked(listBuilds).mock.calls.length).toBe(callsAtSwitch);
	});

	it('a create landing after a site switch never applies the old site list', async () => {
		vi.mocked(getSite).mockImplementation(async (id: string) =>
			site(id, id === SITE_A ? 'SiteA' : 'SiteB')
		);
		vi.mocked(listBuilds).mockImplementation(async (id: string) =>
			id === SITE_A ? [build(SITE_A, 'aaaaaaaa-build-a')] : [build(SITE_B, 'bbbbbbbb-build-b')]
		);
		let resolveCreate!: (v: BuildTask) => void;
		vi.mocked(createBuild).mockImplementation(
			() => new Promise((resolve) => (resolveCreate = resolve))
		);
		mountAt(SITE_A);
		const create = await waitFor(() => {
			const button = findButton(zh['builds.create']);
			expect(button.disabled).toBe(false);
			return button;
		});

		fireEvent.click(create);
		await waitFor(() => expect(createBuild).toHaveBeenCalledWith(SITE_A));
		await act(async () => {
			navigateRef?.(`/sites/${SITE_B}/builds`);
		});
		await waitFor(() => expect(screen.getByText('bbbbbbbb')).toBeDefined());
		const callsAtSwitch = vi.mocked(listBuilds).mock.calls.length;

		await act(async () => {
			resolveCreate(build(SITE_A, 'created-late'));
		});

		expect(screen.getByText('bbbbbbbb')).toBeDefined();
		expect(screen.queryByText('createdl')).toBeNull();
		expect(vi.mocked(listBuilds).mock.calls.length).toBe(callsAtSwitch);
	});

	it('a close response after unmount still closes the original window', async () => {
		vi.mocked(getSite).mockResolvedValue(site(SITE_A, 'SiteA'));
		vi.mocked(listBuilds).mockResolvedValue([build(SITE_A, 'b1-unmount')]);
		vi.mocked(createPreviewLink).mockResolvedValue(
			previewLink('http://127.0.0.1:49301/__preview__/tok2')
		);
		let resolveClose!: () => void;
		vi.mocked(closePreviewLink).mockImplementation(
			() => new Promise<void>((resolve) => (resolveClose = resolve))
		);
		const win = fakeWindow();
		stubOpen(null).mockReturnValueOnce(win as unknown as Window);
		const view = mountAt(SITE_A);
		await waitFor(() => expect(findButton(zh['builds.preview'] as string)).toBeDefined());

		await act(async () => {
			fireEvent.click(findButton(zh['builds.preview'] as string));
		});
		await waitFor(() => expect(win.location.href).not.toBe(''));
		await confirmPopconfirm(zh['builds.previewClose'] as string, 0);
		view.unmount();

		await act(async () => {
			resolveClose();
		});
		expect(win.close).toHaveBeenCalled();
		expect(vi.mocked(closePreviewLink)).toHaveBeenCalledWith(SITE_A, 'b1-unmount');
	});
});

describe('Deployment activity session expiry', () => {
	it('a real 401 routes the page to the login screen', async () => {
		vi.mocked(getSite).mockResolvedValue(site(SITE_A, 'SiteA'));
		vi.mocked(listBuilds).mockRejectedValue(new ApiError(401, 'unauthenticated', '', null));
		mountAt(SITE_A);
		await waitFor(() => expect(screen.getByText('login')).toBeDefined());
	});
});

it('pins a guarded rebuild to its returned ID and preserves the selected content while clearing obsolete filters', async () => {
	const old = build(SITE_A, 'old-fixture');
	const next = build(SITE_A, 'new-fixture');
	const digest = `sha256:${'a'.repeat(64)}`;
	vi.mocked(getSite).mockResolvedValue(site(SITE_A, 'Site A'));
	vi.mocked(listBuilds).mockResolvedValue([old, next]);
	vi.mocked(createBuild).mockResolvedValue(next);
	mountAt(SITE_A, `?buildId=${old.id}&filter=pending&resource=friends&scope=platform&digest=${digest}`);
	await waitFor(() => expect(findButton(zh['builds.create']).disabled).toBe(false));
	fireEvent.click(findButton(zh['builds.create']));
	await waitFor(() => expect(new URLSearchParams(latestSearch).get('buildId')).toBe(next.id));
	const params = new URLSearchParams(latestSearch);
	expect(params.get('tab')).toBe('activity');
	expect(params.get('filter')).toBeNull();
	expect(params.get('resource')).toBe('friends');
	expect(params.get('scope')).toBe('platform');
	expect(params.get('digest')).toBe(digest);
	expect(createBuild).toHaveBeenCalledWith(SITE_A, { resource: 'friends', scope: 'platform', digest });
});

it('offers manual publication only after an automatic deployment stops using the build', async () => {
	const ready = build(SITE_A, 'pending-build');
	vi.mocked(getSite).mockResolvedValue(site(SITE_A, 'Site A'));
	vi.mocked(listBuilds)
		.mockResolvedValueOnce([{ ...ready, deploymentStatus: 'publishing' }])
		.mockResolvedValue([{ ...ready, deploymentStatus: 'failed' }]);
	mountAt(SITE_A);
	await screen.findByText(zh['delivery.publishing']);
	expect(matchingButtons(zh['releases.publish'])).toHaveLength(0);
	const publish = await waitFor(() => findButton(zh['releases.publish']), { timeout: 7000 });
	expect(publish.closest('tr')).toBe(screen.getByText(ready.id.slice(0, 8)).closest('tr'));
}, 15000);

it.each([
	['builds', 'buildId'],
	['tasks', 'task'],
	['releases', 'build']
])('opens only the requested activity row from a legacy %s link', async (tab, key) => {
	const selected = { ...build(SITE_A, 'aaaaaaaa-build-a'), deploymentStatus: 'failed' as const };
	const other = build(SITE_A, 'bbbbbbbb-build-b');
	vi.mocked(getSite).mockResolvedValue(site(SITE_A, 'Site A'));
	vi.mocked(listBuilds).mockResolvedValue([selected, other]);
	mountAt(SITE_A, `?tab=${tab}&${key}=${selected.id}`);
	await screen.findByText('aaaaaaaa');
	expect(screen.queryByText('bbbbbbbb')).toBeNull();
	fireEvent.click(findButton(zh['delivery.allActivity']));
	await screen.findByText('bbbbbbbb');
	expect(new URLSearchParams(latestSearch).get(key)).toBeNull();
});
