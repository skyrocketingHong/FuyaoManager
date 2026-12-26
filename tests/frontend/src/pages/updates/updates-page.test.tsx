// @vitest-environment jsdom
import { getVisibleButton } from '../../../../fixtures/visible-button';
import { compareVersions, displayVersion } from '../../../../../frontend/src/lib/updates/version.mjs';
import { afterAll, afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App as AntApp, ConfigProvider } from 'antd';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { PageHeaderProvider, usePageHeaderContent } from 'manager-ui/forms';
import UpdatesPage from '../../../../../frontend/src/pages/updates/UpdatesPage';
import { setLocale } from '../../../../../frontend/src/lib/i18n/index';
import * as service from '../../../../../frontend/src/lib/api/updates';

declare const process: { env: { NODE_ENV: string | undefined } };

vi.mock('../../../../../frontend/src/lib/api/updates', () => ({ readUpdates: vi.fn(), manageUpdates: vi.fn() }));
const originalMode = vi.hoisted(() => {
	const old = process.env.NODE_ENV;
	process.env.NODE_ENV = 'development';
	return old;
});
afterAll(() => {
	process.env.NODE_ENV = originalMode;
});

const initial = (): service.UpdateStatus => ({
	enabled: true,
	repository: 'owner/repo',
	channel: 'main',
	auto: false,
	pinned: false,
	checking: false,
	updating: false,
	tokenSet: false,
	managerCommit: 'a'.repeat(40),
	current: {
		version: '0.7.0',
		commit: 'a'.repeat(40),
		runId: 1,
		attempt: 1,
		branch: 'main',
		createdAt: '',
		url: ''
	},
	previous: null,
	versions: [
		{
			version: '0.8.0',
			commit: 'b'.repeat(40),
			runId: 2,
			attempt: 1,
			branch: 'main',
			createdAt: '2026-11-15T00:00:00Z',
			url: ''
		}
	],
	task: null,
	// An updater that already checked: the page does not add a check of its own.
	lastCheck: '2026-12-01T00:00:00Z',
	lastError: '',
	logs: []
});

function Header() {
	const header = usePageHeaderContent();
	return <header>{header?.leading}{header?.actions}</header>;
}
function mount(path = '/updates') {
	const router = createMemoryRouter(
		[
			{
				path: '/updates',
				element: (
					<ConfigProvider theme={{ token: { motion: false } }}>
						<AntApp>
							<PageHeaderProvider scope="updates">
								<Header />
								<UpdatesPage />
							</PageHeaderProvider>
						</AntApp>
					</ConfigProvider>
				)
			}
		],
		{ initialEntries: [path] }
	);
	return render(<RouterProvider router={router} />);
}
function button(label: string) {
	return screen.getByRole('button', {
		name: (name) => name.replace(/\s/g, '') === label.replace(/\s/g, '')
	});
}
async function more(component: string, action: string) {
	const row = screen.getByText(component).closest('tr')!;
	fireEvent.click(getVisibleButton(row, 'More actions for ' + component));
	fireEvent.click(await screen.findByRole('menuitem', { name: action }));
}
beforeEach(() => {
	setLocale('en-US');
	vi.mocked(service.readUpdates).mockResolvedValue(initial());
	vi.mocked(service.manageUpdates).mockResolvedValue(initial());
});
afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

it('keeps header hooks stable across load, failure, retry and success', async () => {
	vi.mocked(service.readUpdates).mockRejectedValueOnce(new Error('offline'));
	mount();
	await screen.findByText('Updater status is unavailable. Refresh to verify the original task.');
	fireEvent.click(button('Retry'));
	await screen.findByText('Application');
	expect(screen.queryByRole('switch')).toBeNull();
	expect(screen.queryByText('Available CI builds')).toBeNull();
	expect(button('Install latest').hasAttribute('disabled')).toBe(false);
	fireEvent.click(screen.getByText('Update settings'));
	await screen.findByText('Update policy');
	expect(screen.queryByRole('button', { name: 'Install latest' })).toBeNull();
	expect(screen.getByRole('switch', { name: 'Automatic updates' }).getAttribute('aria-checked')).toBe('false');
	expect(screen.getByRole('switch', { name: 'Pin running version' }).getAttribute('aria-checked')).toBe('false');
});

it('shows the completed update check as an antd message without moving the page', async () => {
	mount();
	await screen.findByText('Application');
	await more('Application', 'Check updates');
	const notice = await screen.findByText('Update check completed.');
	expect(notice.closest('.ant-message')).not.toBeNull();
	expect(document.querySelector('.updates-page')?.textContent).not.toContain(
		'Update check completed.'
	);
});

it('updates and rolls back the console on its own behind its pointer', async () => {
	const consoleState = { ...initial(), frontend: { managed: true, previous: null, current: initial().current } };
	const running: service.UpdateStatus = {
		...consoleState,
		updating: true,
		task: { id: 'task-console', status: 'running', phase: 'accepted', component: 'frontend', commit: 'b'.repeat(40), startedAt: '' }
	};
	// The first read serves the page and the second the pre-confirmation
	// refresh; later reads report the admitted task.
	vi.mocked(service.readUpdates)
		.mockResolvedValueOnce(consoleState)
		.mockResolvedValueOnce(consoleState)
		.mockResolvedValue(running);
	vi.mocked(service.manageUpdates).mockResolvedValue(running);
	mount();
	await screen.findByText('Console');
	expect(screen.queryByText(/The console switches together with the application release/)).toBeNull();
	// No console release to go back to yet.
	expect(screen.queryByText('Roll back console')).toBeNull();
	fireEvent.click(button('Update console'));
	const dialog = await screen.findByRole('dialog', { name: 'Update the console?' });
	expect(within(dialog).getByText(/Only the console assets switch/)).toBeTruthy();
	expect(service.manageUpdates).not.toHaveBeenCalled();
	fireEvent.click(within(dialog).getByRole('button', { name: 'Update console' }));
	await waitFor(() => expect(service.manageUpdates).toHaveBeenCalledWith({ action: 'update-frontend', runId: 2, commit: 'b'.repeat(40) }));
	expect(await screen.findByText('task-console')).toBeTruthy();
	expect(screen.getByText('Console', { selector: '.status-tag' })).toBeTruthy();
});

it('refuses a console rollback whose previous release changed before confirmation', async () => {
	const previous = { ...initial().current, version: '0.6.0', commit: 'c'.repeat(40) };
	const consoleState = { ...initial(), frontend: { managed: true, previous, current: initial().current } };
	// Another client moved the console pointer before the confirmation was
	// confirmed, so the previous console release listed is no longer there.
	vi.mocked(service.readUpdates)
		.mockResolvedValueOnce(consoleState)
		.mockResolvedValue({ ...consoleState, frontend: { ...consoleState.frontend, previous: null } });
	vi.mocked(service.manageUpdates).mockResolvedValue(consoleState);
	mount();
	await screen.findByText('Console');
	await more('Console', 'Roll back console');
	const dialog = await screen.findByRole('dialog', { name: 'Roll back the console?' });
	fireEvent.click(within(dialog).getByRole('button', { name: 'Roll back console' }));
	await screen.findByText('Update source or running version changed. Check updates again.');
	expect(service.manageUpdates).not.toHaveBeenCalled();
});

it('checks once on its own when the updater has no catalog yet', async () => {
	// A fresh updater (or a channel just switched) has not checked: the
	// builds appear without the administrator clicking Check updates.
	vi.mocked(service.readUpdates).mockResolvedValue({ ...initial(), lastCheck: '', versions: [] });
	vi.mocked(service.manageUpdates).mockResolvedValue(initial());
	mount();
	await screen.findByText('Application');
	await waitFor(() => expect(service.manageUpdates).toHaveBeenCalledWith({ action: 'check' }));
	expect(service.manageUpdates).toHaveBeenCalledTimes(1);
	// The check's own reply filled the catalog; the page asks for nothing more.
});

it('requires confirmation and sends a checked commit and run, then retains the task receipt', async () => {
	vi.mocked(service.readUpdates).mockResolvedValue(initial());
	vi.mocked(service.manageUpdates).mockImplementation(async (action) => ({
		...initial(),
		updating: action.action === 'deploy',
		task: {
			id: 'task-2',
			status: 'running',
			phase: 'downloading',
			commit: 'b'.repeat(40),
			startedAt: ''
		}
	}));
	mount();
	await screen.findByText('Application');
	fireEvent.click(button('Install latest'));
	const dialog = await screen.findByRole('dialog', { name: 'Deploy this application build?' });
	expect(service.manageUpdates).not.toHaveBeenCalled();
	const deploy = within(dialog).getByRole('button', { name: 'Deploy selected build' });
	expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBe(document.activeElement);
	fireEvent.click(deploy);
	await waitFor(() =>
		expect(service.manageUpdates).toHaveBeenCalledWith({
			action: 'deploy',
			runId: 2,
			commit: 'b'.repeat(40)
		})
	);
});

it('keeps checks available but disables deployments while pinned', async () => {
	vi.mocked(service.readUpdates).mockResolvedValue({ ...initial(), pinned: true });
	mount();
	const application = (await screen.findByText('Application')).closest('tr')!;
	expect(screen.queryByRole('button', { name: 'Install latest' })).toBeNull();
	const check = getVisibleButton(application, 'Check updates');
	expect(check.hasAttribute('disabled')).toBe(false);
	expect(check.getAttribute('aria-disabled')).not.toBe('true');
	await more('Application', 'Choose build');
	const deploy = await screen.findByText('Deploy selected build');
	const row = deploy.closest('tr')!;
	expect(getVisibleButton(row, 'Deploy selected build').hasAttribute('disabled')).toBe(true);
	expect(service.manageUpdates).not.toHaveBeenCalled();
}, 15_000);

it('distinguishes an absent supervisor', async () => {
	vi.mocked(service.readUpdates).mockResolvedValue({ ...initial(), enabled: false });
	mount();
	await screen.findByText('The platform update supervisor has not been configured.');
});

it('rejects a confirmation after another client changes the update channel', async () => {
	mount();
	await screen.findByText('Application');
	fireEvent.click(button('Install latest'));
	const dialog = await screen.findByRole('dialog', { name: 'Deploy this application build?' });
	vi.mocked(service.readUpdates).mockResolvedValue({ ...initial(), channel: 'dev', versions: [] });
	await act(async () => {
		fireEvent.click(within(dialog).getByRole('button', { name: 'Deploy selected build' }));
	});
	await waitFor(() => expect(service.readUpdates).toHaveBeenCalledTimes(2));
	expect(service.manageUpdates).not.toHaveBeenCalled();
});

it('polls the original receipt after a lost response without submitting twice', async () => {
	mount();
	await screen.findByText('Application');
	fireEvent.click(button('Install latest'));
	const dialog = await screen.findByRole('dialog', { name: 'Deploy this application build?' });
	vi.mocked(service.manageUpdates).mockImplementationOnce(async () => {
		vi.mocked(service.readUpdates).mockResolvedValue({
			...initial(),
			updating: true,
			task: {
				id: 'original-receipt',
				status: 'running',
				phase: 'switching',
				commit: 'b'.repeat(40),
				startedAt: ''
			}
		});
		throw new Error('connection interrupted');
	});
	fireEvent.click(within(dialog).getByRole('button', { name: 'Deploy selected build' }));
	await screen.findByText(
		'The result is awaiting confirmation. Refresh the original task; this action will not be submitted again automatically.'
	);
	await screen.findByText('original-receipt');
	expect(service.manageUpdates).toHaveBeenCalledTimes(1);
	expect(button('Install latest').hasAttribute('disabled')).toBe(true);
});

it('rechecks the repository before clearing its configured token', async () => {
	const configured = { ...initial(), tokenSet: true };
	vi.mocked(service.readUpdates).mockResolvedValue(configured);
	mount('/updates?tab=credentials');
	await screen.findByText('Token configured. Enter a new token to replace it.');
	fireEvent.click(button('Clear token'));
	const dialog = await screen.findByRole('dialog', { name: 'Clear token' });

	vi.mocked(service.readUpdates).mockResolvedValue({ ...configured, repository: 'other/repo' });
	fireEvent.click(within(dialog).getByRole('button', { name: 'Clear token' }));
	await screen.findByText('The repository or channel changed. Review the current settings before changing the token.');
	expect(service.manageUpdates).not.toHaveBeenCalled();
});

it('confirms the checked Caddy versions before requesting a service restart', async () => {
	const status = { ...initial(), caddy: { current: '2.9.1', latest: '2.10.0', checkedAt: '' } };
	vi.mocked(service.readUpdates).mockResolvedValue(status);
	vi.mocked(service.manageUpdates).mockResolvedValue(status);
	mount();
	await screen.findByText('2.10.0');
	await more('Caddy', 'Check Caddy version');
	await screen.findByText('Update check completed.');
	fireEvent.click(button('Update Caddy'));
	const dialog = await screen.findByRole('dialog', { name: 'Update Caddy' });
	expect(within(dialog).getByText(/from 2\.9\.1 to 2\.10\.0 and restart/)).toBeTruthy();
	expect(service.manageUpdates).toHaveBeenCalledTimes(1);
	fireEvent.click(within(dialog).getByRole('button', { name: 'Update Caddy' }));
	await waitFor(() => expect(service.manageUpdates).toHaveBeenCalledWith({
		action: 'update-caddy', currentVersion: '2.9.1', version: '2.10.0'
	}));
});

it('compares complete product versions independently of build and CI provenance', () => {
	expect(compareVersions('27.0.0-beta.11+1A9123', '27.0.0-beta.2')).toBeGreaterThan(0);
	expect(compareVersions('27.0.0-beta.11', '27.0.0')).toBeLessThan(0);
	expect(compareVersions('27.0.0+123', '27.0.0+124')).toBe(0);
	expect(compareVersions('28.0', '27.0.0')).toBeNaN();
	expect(compareVersions('28.0.0-rc.01', '27.0.0')).toBeNaN();
	expect(displayVersion('27.0.0')).toBe('27');
	expect(displayVersion('27.10.0')).toBe('27.10');
	expect(displayVersion('27.0.0-rc.1+01')).toBe('27.0.0-rc.1+01');
});

const decorations = {
	current: '27.4.1', latest: '27.5.2', previous: '', canRollback: true, checkedAt: '2026-12-26T01:00:00Z'
};

it('checks and installs the exact decoration release after confirmation and shows the receipt', async () => {
	const first = { ...initial(), decorations: { ...decorations, current: '', latest: '', checkedAt: '', canRollback: false } };
	const checked = { ...first, decorations: { ...first.decorations, latest: decorations.latest, checkedAt: decorations.checkedAt } };
	vi.mocked(service.readUpdates).mockResolvedValue(first);
	vi.mocked(service.manageUpdates).mockImplementationOnce(async () => {
		vi.mocked(service.readUpdates).mockResolvedValue(checked);
		return checked;
	});
	mount();
	await screen.findByText('Decoration package');
	expect(screen.queryByText('Install decoration package')).toBeNull();
	fireEvent.click(button('Check decoration updates'));
	await screen.findByText('27.5.2');
	expect(service.manageUpdates).toHaveBeenCalledWith({ action: 'check-decorations' });
	fireEvent.click(button('Install decoration package'));
	const dialog = await screen.findByRole('dialog', { name: 'Install decoration package' });
	expect(within(dialog).getByText(/Bundled /)).toBeTruthy();
	expect(within(dialog).getByText('27.5.2')).toBeTruthy();
	expect(service.manageUpdates).toHaveBeenCalledTimes(1);
	const installed: service.UpdateStatus = {
		...checked, decorations: { ...decorations, current: '27.5.2' },
		task: { id: 'decor-install', status: 'succeeded', phase: 'switching', component: 'decorations', version: '27.5.2', startedAt: '', commit: '' }
	};
	vi.mocked(service.manageUpdates).mockImplementationOnce(async () => {
		vi.mocked(service.readUpdates).mockResolvedValue(installed);
		return installed;
	});
	fireEvent.click(within(dialog).getByRole('button', { name: 'Install decoration package' }));
	await screen.findByText('Reload the page to use the selected decoration package.');
	expect(service.manageUpdates).toHaveBeenLastCalledWith({ action: 'update-decorations', currentVersion: '', version: '27.5.2' });
	expect(service.manageUpdates).toHaveBeenCalledTimes(2);
});

it('allows returning from the first independent decoration package to the bundled renderer', async () => {
	const status = { ...initial(), decorations };
	vi.mocked(service.readUpdates).mockResolvedValue(status);
	vi.mocked(service.manageUpdates).mockResolvedValue(status);
	mount();
	await screen.findByText('Decoration package');
	await more('Decoration package', 'Roll back decoration package');
	const dialog = await screen.findByRole('dialog', { name: 'Roll back decoration package' });
	expect(within(dialog).getByText(/Bundled /)).toBeTruthy();
	fireEvent.click(within(dialog).getByRole('button', { name: 'Roll back decoration package' }));
	await waitFor(() => expect(service.manageUpdates).toHaveBeenCalledWith({
		action: 'rollback-decorations', currentVersion: '27.4.1', version: ''
	}));
});

it('does not switch decoration packages when the checked target or pin changes', async () => {
	vi.mocked(service.readUpdates).mockResolvedValueOnce({ ...initial(), decorations }).mockResolvedValue({
		...initial(), pinned: true, decorations: { ...decorations, latest: '27.5.3' }
	});
	mount();
	await screen.findByText('Decoration package');
	fireEvent.click(button('Install decoration package'));
	const dialog = await screen.findByRole('dialog', { name: 'Install decoration package' });
	fireEvent.click(within(dialog).getByRole('button', { name: 'Install decoration package' }));
	await screen.findByText('Update source or running version changed. Check updates again.');
	expect(service.manageUpdates).not.toHaveBeenCalled();
});

it('hides switching actions on an unmanaged installation and offers no downgrade', async () => {
	const view = mount();
	const row = (await screen.findByText('Decoration package')).closest('tr')!;
	fireEvent.click(within(row).getByRole('button', { name: 'Details' }));
	await screen.findByText(/To manage decoration packages/);
	expect(screen.queryByText('Check decoration updates')).toBeNull();
	view.unmount();
	vi.mocked(service.readUpdates).mockResolvedValue({ ...initial(), decorations: { ...decorations, latest: '27.3.9', canRollback: false } });
	mount();
	await screen.findByText('27.3.9');
	expect(screen.queryByText('Install decoration package')).toBeNull();
	expect(screen.queryByText('Roll back decoration package')).toBeNull();
});

it('shows build trains for same-version targets and rejects a changed console candidate', async () => {
	const status = initial();
	status.current.buildNumber = '1A98';
	status.frontend = { managed: true, current: status.current, previous: null };
	status.versions[0] = { ...status.versions[0], version: status.current.version, buildNumber: '1A99' };
	vi.mocked(service.readUpdates).mockResolvedValue(status);
	mount('/updates?tab=versions');
	const row = (await screen.findByText('Console')).closest('tr')!;
	expect(row.textContent).toContain('0.7 (1A98)');
	expect(row.textContent).toContain('0.7 (1A99)');
	fireEvent.click(button('Update console'));
	const dialog = await screen.findByRole('dialog');
	expect(dialog.textContent).toContain('0.7 (1A99)');
	vi.mocked(service.readUpdates).mockResolvedValue({ ...status, versions: [{ ...status.versions[0], runId: 3 }] });
	fireEvent.click(within(dialog).getByRole('button', { name: 'Update console' }));
	await screen.findByText('Update source or running version changed. Check updates again.');
	expect(service.manageUpdates).not.toHaveBeenCalled();
});

it('shows the verified terminal receipt instead of the last running phase', async () => {
	vi.mocked(service.readUpdates).mockResolvedValue({ ...initial(),
		task: { id: 'verified', status: 'succeeded', phase: 'switching', version: '27.0.0',
			buildNumber: '1A99', commit: 'b'.repeat(40), startedAt: '', finishedAt: '2026-12-26T01:00:00Z' } });
	mount('/updates?tab=activity');
	await screen.findByText('Completed and verified');
	expect(screen.getByText('27 (1A99)')).toBeTruthy();
	expect(screen.queryByText('Switching and verifying the running commit')).toBeNull();
	expect(screen.getByRole('link', { name: 'Related audit events' }).getAttribute('href')).toBe('/logs?operation=managePlatformUpdates');
});

it('guards an unsaved token against channel changes and a replaced repository', async () => {
	mount('/updates?tab=settings');
	const input = await screen.findByLabelText('GitHub read token');
	fireEvent.change(input, { target: { value: 'unsaved-example' } });
	expect((screen.getByRole('combobox') as HTMLInputElement).disabled).toBe(true);
	vi.mocked(service.readUpdates).mockResolvedValue({ ...initial(), repository: 'other/repo' });
	fireEvent.click(button('Save'));
	await screen.findByText('The repository or channel changed. Review the current settings before changing the token.');
	expect(service.manageUpdates).not.toHaveBeenCalled();
	expect((input as HTMLInputElement).value).toBe('unsaved-example');
});
