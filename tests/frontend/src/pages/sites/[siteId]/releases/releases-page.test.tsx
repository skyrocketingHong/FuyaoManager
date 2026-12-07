// @vitest-environment jsdom
import { expect, it, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import { render, screen, act, waitFor, cleanup, within } from '@testing-library/react';
import { fireEvent } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { App as AntApp, ConfigProvider } from 'antd';
import { ApiError } from '../../../../../../../frontend/src/lib/api/client';
import type { BuildTask, Release, Site } from '../../../../../../../frontend/src/lib/api/management';

vi.mock('../../../../../../../frontend/src/lib/api/management', async (importOriginal) => {
	const actual = await importOriginal<typeof import('../../../../../../../frontend/src/lib/api/management')>();
	return {
		...actual,
		getSite: vi.fn(),
		listBuilds: vi.fn(),
		listReleases: vi.fn(),
		getCurrentRelease: vi.fn(),
		createRelease: vi.fn(),
		rollbackRelease: vi.fn(),
		getSiteEdge: vi.fn()
	};
});

vi.mock('../../../../../../../frontend/src/lib/api/delivery', async (importOriginal) => ({
	...await importOriginal<typeof import('../../../../../../../frontend/src/lib/api/delivery')>(),
	uploadStaticPackage: vi.fn()
}));
import { uploadStaticPackage } from '../../../../../../../frontend/src/lib/api/delivery';

import {
	getSite,
	getSiteEdge,
	listBuilds,
	listReleases,
	getCurrentRelease,
	createRelease, rollbackRelease
} from '../../../../../../../frontend/src/lib/api/management';
import SiteDeploymentPage from '../../../../../../../frontend/src/pages/sites/[siteId]/releases/SiteDeploymentPage';
import SiteBoundary from '../../../../../../../frontend/src/components/layout/SiteBoundary';
import { setLocale } from '../../../../../../../frontend/src/lib/i18n/index';
import en from '../../../../../../../frontend/src/lib/i18n/locales/en-US.json';
import { getVisibleButton } from '../../../../../../fixtures/visible-button';

const SITE = '11111111-1111-1111-1111-111111111111';

const site = (): Site => ({
	siteId: SITE,
	slug: 'blog',
	visibility: 'private',
	provisionState: 'ready',
	name: 'Site',
	description: '',
	defaultLocale: 'zh-CN',
	role: 'owner',
	settingsRevision: 1,
	createdAt: '2026-01-01T00:00:00Z',
	updatedAt: '2026-01-01T00:00:00Z'
});

const succeededBuild = (id: string): BuildTask => ({
	id,
	siteId: SITE,
	status: 'succeeded',
	requestedBy: SITE,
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
	previewActive: false
});

const releaseRow = (id: string, buildId: string, status: Release['status']): Release => ({
	id,
	siteId: SITE,
	buildId,
	theme: { themeId: 'fuyao-homepage', version: '27.1.1', manifestDigest: 'a'.repeat(64) },
	inputDigests: null,
	routes: { spaFallback: null, urlConventions: [] },
	reasons: ['manual'],
	status,
	failure: null,
	createdBy: SITE,
	createdAt: '2026-01-01T00:00:00Z',
	activatedAt: null,
	supersededAt: null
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

const OTHER_SITE = '22222222-2222-2222-2222-222222222222';

function mount(search = '') {
	const router = createMemoryRouter([
		{
			path: '/sites/:siteId/releases',
			element: <ConfigProvider theme={{ token: { motion: false } }}>
				<AntApp><SiteBoundary><SiteDeploymentPage /></SiteBoundary></AntApp>
			</ConfigProvider>
		}
	], { initialEntries: [`/sites/${SITE}/releases${search}`] });
	return { ...render(<RouterProvider router={router} />), router };
}

function useWorkspace(deployable: boolean, overrides?: Partial<NonNullable<Site['workspace']>>) {
	vi.mocked(getSite).mockResolvedValue({
		...site(), workspace: {
			themeEnabled: true, themeSelectable: true, buildable: true, deployable, hasCaddy: true,
			...overrides
		}
	});
}

function live(release: Release) {
	vi.mocked(getCurrentRelease).mockResolvedValue({ release, originUrl: 'https://site.example/' });
}

function recordRow(id: string) {
	return screen.getByText(id.slice(0, 8)).closest('tr')!;
}

function row(id: string) {
	return within(recordRow(id));
}

async function openPublish(id: string) {
	await screen.findByText(id.slice(0, 8));
	const button = await waitFor(() => {
		const action = getVisibleButton(recordRow(id), en['releases.publish']) as HTMLButtonElement;
		expect(action.disabled).toBe(false);
		return action;
	});
	fireEvent.click(button);
}

async function confirm(label: string) {
	const dialog = await screen.findByRole('dialog', { name: label });
	await act(async () => {
		fireEvent.click(getVisibleButton(dialog, label));
	});
	return dialog;
}

beforeEach(() => {
	vi.stubEnv('NODE_ENV', 'development');
	setLocale('en-US');
	vi.resetAllMocks();
	useWorkspace(true);
	vi.mocked(listBuilds).mockResolvedValue([]);
	vi.mocked(listReleases).mockResolvedValue([]);
	vi.mocked(getCurrentRelease).mockRejectedValue(new ApiError(404, 'no_live_release', '', null));
});

afterEach(() => {
	cleanup();
	vi.unstubAllEnvs();
});

it('publishes the exact prepared artifact and rolls back to a historical release on the same page', async () => {
	const prepared = succeededBuild('prepared-build');
	const alternative = succeededBuild('different-build');
	const old = releaseRow('older-release', 'retired-build', 'live');
	const next = releaseRow('new-live-release', prepared.id, 'live');
	let finishHistoryRefresh!: (releases: Release[]) => void;
	const restoredHistory = new Promise<Release[]>((resolve) => { finishHistoryRefresh = resolve; });
	vi.mocked(listBuilds).mockResolvedValue([alternative, prepared]);
	vi.mocked(listReleases).mockResolvedValue([old]);
	live(old);
	vi.mocked(createRelease).mockImplementation(async () => {
		vi.mocked(listReleases).mockResolvedValue([next, { ...old, status: 'superseded' }]);
		live(next);
		return next;
	});
	vi.mocked(rollbackRelease).mockImplementation(async () => {
		vi.mocked(listReleases).mockReturnValue(restoredHistory);
		live(old);
		return old;
	});

	const { router } = mount();
	await screen.findByText('older-re');
	expect(row(old.id).getByText(en['releases.status.live'])).toBeTruthy();
	expect(row(prepared.id).getByRole('button', { name: en['builds.preview'] })).toBeTruthy();
	fireEvent.click(getVisibleButton(recordRow(prepared.id), en['releases.publish']));
	expect(createRelease).not.toHaveBeenCalled();
	const publishDialog = await confirm(en['releases.publish']);
	expect(await screen.findByText('new-live')).toBeTruthy();
	expect(row(prepared.id).queryByRole('button', { name: en['releases.publish'] })).toBeNull();
	expect(createRelease).toHaveBeenCalledExactlyOnceWith(SITE, { buildId: prepared.id, reasons: ['manual'] });
	await waitFor(() => expect(publishDialog.isConnected).toBe(false));

	fireEvent.click(getVisibleButton(recordRow(old.id), en['releases.rollback']));
	await confirm(en['releases.rollback']);
	expect(rollbackRelease).toHaveBeenCalledExactlyOnceWith(SITE, old.id);
	expect(row(old.id).getByText(en['releases.status.superseded'])).toBeTruthy();
	await act(async () => {
		finishHistoryRefresh([{ ...next, status: 'superseded' }, old]);
	});
	expect(await row(old.id).findByText(en['releases.status.live'])).toBeTruthy();
	expect(row(old.id).queryByRole('button', { name: en['releases.rollback'] })).toBeNull();
	expect(row(next.id).getByText(en['releases.status.superseded'])).toBeTruthy();
	expect(router.state.location.search).toBe('');
}, 15000);

it('expands the original release from a legacy link and keeps other artifacts out of the focused view', async () => {
	const old = succeededBuild('old-theme-build');
	const unrelated = succeededBuild('different-build');
	const history = releaseRow('historical-release', old.id, 'superseded');
	vi.mocked(listBuilds).mockResolvedValue([unrelated, old]);
	vi.mocked(listReleases).mockResolvedValue([history]);
	mount(`?tab=releases&releaseId=${history.id}`);
	expect(await screen.findByText('historic')).toBeTruthy();
	expect(screen.getByText('old-them')).toBeTruthy();
	expect(screen.queryByText('differen')).toBeNull();
	expect(row(history.id).getByRole('button', { name: en['releases.rollback'] })).toBeTruthy();
	fireEvent.click(screen.getByRole('button', { name: en['delivery.allActivity'] }));
	expect(await screen.findByText('differen')).toBeTruthy();
});

it('shows a persisted publish failure on the artifact and lets the same artifact be retried', async () => {
	const build = succeededBuild('retry-build');
	const failed = {
		...releaseRow('failed-release', build.id, 'failed'),
		failure: { stage: 'artifacts', message: 'Missing output', missingArtifacts: ['sitemap.xml'] }
	};
	vi.mocked(listBuilds).mockResolvedValue([build]);
	vi.mocked(createRelease).mockImplementation(async () => {
		vi.mocked(listReleases).mockResolvedValue([failed]);
		throw new ApiError(422, 'internal_error', '', null, failed);
	});
	mount();
	await openPublish(build.id);
	await confirm(en['releases.publish']);
	await screen.findByText('failed-r');
	expect(row(failed.id).getByText(/sitemap\.xml/)).toBeTruthy();
	expect(row(build.id).getByRole<HTMLButtonElement>('button', { name: en['releases.publish'] }).disabled).toBe(false);
});

it('shows a 409 release conflict for the selected build', async () => {
	const build = succeededBuild('conflict-build');
	vi.mocked(listBuilds).mockResolvedValue([build]);
	vi.mocked(createRelease).mockRejectedValue(new ApiError(409, 'release_build_conflict', '', null));
	mount();
	await openPublish(build.id);
	await confirm(en['releases.publish']);
	expect(await screen.findByText(en['error.releaseBuildConflict'])).toBeTruthy();
});

it.each(['isolated', 'foreign', 'declared'] as const)(
	'keeps history and hides live writes when deployment capability is %s',
	async (mode) => {
		if (mode === 'declared') useWorkspace(false);
		else vi.mocked(getSite).mockResolvedValue(site());
		vi.mocked(getSiteEdge).mockResolvedValue({
			site: {
				siteId: mode === 'foreign' ? OTHER_SITE : SITE, slug: 'blog', visibility: 'private', port: 41000,
				originUrl: 'https://site.example/', currentOk: true
			},
			enabled: true, isolated: mode === 'isolated', inSync: true
		});
		vi.mocked(listBuilds).mockResolvedValue([succeededBuild('ready-build')]);
		const active = releaseRow('active-release', 'old-build', 'live');
		live(active);
		vi.mocked(listReleases).mockResolvedValue([active, releaseRow('archive-release', 'old-build', 'superseded')]);
		mount();
		expect(await screen.findByText('archive-')).toBeTruthy();
		expect(screen.queryByRole('button', { name: en['releases.publish'] })).toBeNull();
		expect(screen.queryByRole('button', { name: en['releases.rollback'] })).toBeNull();
		expect(screen.queryByRole('link', { name: en['releases.open'] })).toBeNull();
		if (mode === 'declared') expect(getSiteEdge).not.toHaveBeenCalled();
	}
);

it('offers a retry when legacy edge facts are unavailable', async () => {
	vi.mocked(getSite).mockResolvedValue(site());
	vi.mocked(getSiteEdge).mockRejectedValue(new Error('network down'));
	mount();
	expect(await screen.findByText(en['edge.loadFailed'])).toBeTruthy();
	expect(screen.getByRole('button', { name: en['common.retry'] })).toBeTruthy();
});

it('ignores completion of a publish from the previous site', async () => {
	vi.mocked(getSite).mockImplementation(async (siteId) => ({
		...site(), siteId,
		workspace: { themeEnabled: true, themeSelectable: true, buildable: true, deployable: true, hasCaddy: true }
	}));
	const build = succeededBuild('a-build-1');
	vi.mocked(listBuilds).mockImplementation(async (id) => id === SITE ? [build] : []);
	let finish!: (release: Release) => void;
	vi.mocked(createRelease).mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
	const { router } = mount();
	fireEvent.click(await screen.findByRole('button', { name: en['releases.publish'] }));
	await confirm(en['releases.publish']);
	await waitFor(() => expect(createRelease).toHaveBeenCalled());
	await act(async () => router.navigate(`/sites/${OTHER_SITE}/releases`));
	expect(await screen.findByText(en['delivery.emptyActivity'])).toBeTruthy();
	await act(async () => finish(releaseRow('old-publish', build.id, 'live')));
	expect(screen.queryByText('old-publ')).toBeNull();
	expect(listBuilds).toHaveBeenCalledTimes(2);
});

it('uploads and publishes a static ZIP from its own row without selecting a theme', async () => {
	const candidate: BuildTask = { ...succeededBuild('uploaded-package'), artifactKind: 'static_package', theme: null };
	useWorkspace(true, { themeEnabled: false, buildable: false, staticPackageUpload: true });
	vi.mocked(uploadStaticPackage).mockImplementation(async () => {
		vi.mocked(listBuilds).mockResolvedValue([candidate]);
		return candidate;
	});
	vi.mocked(createRelease).mockResolvedValue(releaseRow('zip-release', candidate.id, 'live'));
	const { container, router } = mount();
	await screen.findByRole('button', { name: en['delivery.upload'] });
	const file = new File(['zip'], 'website.zip', { type: 'application/zip' });
	fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [file] } });
	await screen.findByText('uploaded');
	expect(row(candidate.id).getByRole('button', { name: en['builds.preview'] })).toBeTruthy();
	expect(uploadStaticPackage).toHaveBeenCalledExactlyOnceWith(SITE, file, false);
	fireEvent.click(row(candidate.id).getByRole('button', { name: en['releases.publish'] }));
	await confirm(en['releases.publish']);
	expect(createRelease).toHaveBeenCalledExactlyOnceWith(SITE, { buildId: candidate.id, reasons: ['manual'] });
	expect(new URLSearchParams(router.state.location.search).get('buildId')).toBe(candidate.id);
}, 15000);

it('polls active builds and reads release history again after a deployment completes', async () => {
	const build = succeededBuild('automated-build');
	const release = releaseRow('automatic-release', build.id, 'live');
	vi.mocked(listBuilds)
		.mockResolvedValueOnce([{ ...build, status: 'queued', deploymentStatus: 'waiting' }])
		.mockResolvedValueOnce([{ ...build, status: 'running', deploymentStatus: 'waiting' }])
		.mockResolvedValue([{ ...build, deploymentStatus: 'live', deploymentReleaseId: release.id }]);
	mount(`?task=${build.id}`);
	expect(await screen.findByText(en['builds.status.queued'])).toBeTruthy();
	expect(await screen.findByText(en['builds.status.running'], {}, { timeout: 4500 })).toBeTruthy();
	expect(listReleases).toHaveBeenCalledTimes(1);
	expect(getCurrentRelease).toHaveBeenCalledTimes(1);
	vi.mocked(listReleases).mockResolvedValue([release]);
	live(release);
	expect(await screen.findByRole('link', { name: en['releases.open'] }, { timeout: 4500 })).toBeTruthy();
	expect(listReleases).toHaveBeenCalledTimes(2);
	expect(row(build.id).getByText(en['releases.status.live'])).toBeTruthy();
	expect(row(build.id).queryByRole('button', { name: en['releases.publish'] })).toBeNull();
}, 15000);
