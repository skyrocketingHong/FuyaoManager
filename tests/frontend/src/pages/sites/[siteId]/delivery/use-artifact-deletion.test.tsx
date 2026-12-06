// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App as AntApp, ConfigProvider, Table } from 'antd';
import { setCsrfToken } from '../../../../../../../frontend/src/lib/api/client';
import type { ArtifactKind, ArtifactState } from '../../../../../../../frontend/src/lib/api/artifacts';
import { setLocale } from '../../../../../../../frontend/src/lib/i18n/index';
import { useArtifactDeletion } from '../../../../../../../frontend/src/pages/sites/[siteId]/delivery/useArtifactDeletion';

const adminSession = { status: 'authenticated', user: { id: 'admin', platformRole: 'admin' } };
vi.mock('../../../../../../../frontend/src/lib/session/index', () => ({
	sessionSnapshot: () => adminSession,
	subscribeSession: () => () => undefined
}));

type Row = { id: string; status: string; artifactState?: ArtifactState; previewActive?: boolean };
const site = '11111111-1111-1111-1111-111111111111';
const fetchMock = vi.fn<typeof fetch>();
const reload = vi.fn(async () => undefined);

function Actions({ rows, kind, isOwner }: { rows: Row[]; kind: ArtifactKind; isOwner: boolean }) {
	const deletion = useArtifactDeletion(site, isOwner, kind, rows, reload);
	const { selection } = deletion;
	return (
		<>
			{deletion.actions}
			{deletion.error}
			<Table<Row>
				rowKey="id"
				pagination={false}
				dataSource={rows}
				rowSelection={selection && {
					hideSelectAll: true,
					selectedRowKeys: selection.ids,
					getCheckboxProps: selection.checkboxProps,
					onChange: (keys) => selection.select(keys.map(String))
				}}
				columns={[
					{ title: 'Record', dataIndex: 'id' },
					{ title: 'Actions', render: (_, row) => deletion.rowAction(row) }
				]}
			/>
		</>
	);
}

function view(rows: Row[], kind: ArtifactKind, isOwner = true) {
	return (
		<ConfigProvider theme={{ token: { motion: false } }}>
			<AntApp><Actions rows={rows} kind={kind} isOwner={isOwner} /></AntApp>
		</ConfigProvider>
	);
}

function row(id: string) {
	return within(screen.getByText(id).closest('tr')!);
}

function expectRequest(call: number, kind: ArtifactKind, body: object) {
	expect(fetchMock).toHaveBeenNthCalledWith(call, `/api/v1/sites/${site}/${kind}/artifacts/delete`, expect.objectContaining({
		method: 'POST',
		headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': 'test-csrf' },
		body: JSON.stringify(body)
	}));
}

beforeEach(() => {
	setLocale('en-US');
	setCsrfToken('test-csrf');
	reload.mockClear();
	fetchMock.mockReset().mockImplementation(async () => new Response(null, { status: 204 }));
	vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
	cleanup();
	setCsrfToken(null);
	vi.unstubAllGlobals();
});

it('deletes output from the main button and requires the menu plus confirmation to delete build records', async () => {
	render(view([
		{ id: 'completed', status: 'succeeded', artifactState: 'available' },
		{ id: 'preview-open', status: 'succeeded', previewActive: true }
	], 'builds'));
	expect(row('preview-open').getByRole<HTMLInputElement>('checkbox', { name: 'Select record preview-open' }).disabled).toBe(true);
	expect(row('preview-open').queryByRole('button', { name: 'Delete output' })).toBeNull();
	expect(row('preview-open').queryByRole('button', { name: 'More deletion options' })).toBeNull();

	fireEvent.click(row('completed').getByRole('button', { name: 'Delete output' }));
	const output = await screen.findByRole('dialog', { name: 'Delete 1 static outputs?' });
	expect(output.textContent).toContain('Build history and published websites are kept');
	expect(fetchMock).not.toHaveBeenCalled();
	fireEvent.click(within(output).getByRole('button', { name: 'Delete output' }));
	await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
	expectRequest(1, 'builds', { ids: ['completed'] });
	await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

	// The trailing menu is the only entry to record deletion.
	fireEvent.click(row('completed').getByRole('button', { name: 'More deletion options' }));
	fireEvent.click(await screen.findByRole('menuitem', { name: 'Delete records and files' }));
	const records = await screen.findByRole('dialog', { name: 'Permanently delete 1 selected records and their files?' });
	expect(records.textContent).toContain('build history, task workspaces and preview output');
	expect(fetchMock).toHaveBeenCalledTimes(1);
	fireEvent.click(within(records).getByRole('button', { name: 'Delete records and files' }));
	await waitFor(() => expect(reload).toHaveBeenCalledTimes(2));
	expectRequest(2, 'builds', { ids: ['completed'], deleteRecords: true });
}, 15000);

it('keeps deletion unavailable to non-owners and removes only selected historical release records', async () => {
	const rows: Row[] = [
		{ id: 'current', status: 'live' },
		{ id: 'failed-attempt', status: 'failed' },
		{ id: 'retired', status: 'superseded', artifactState: 'deleted' }
	];
	const mounted = render(view(rows, 'releases', false));
	expect(screen.queryByRole('checkbox')).toBeNull();
	expect(row('failed-attempt').queryByRole('button')).toBeNull();
	mounted.rerender(view(rows, 'releases'));
	expect(row('current').getByRole<HTMLInputElement>('checkbox', { name: 'Select record current' }).disabled).toBe(true);
	expect(row('current').queryByRole('button')).toBeNull();
	fireEvent.click(row('failed-attempt').getByRole('checkbox', { name: 'Select record failed-attempt' }));
	fireEvent.click(row('retired').getByRole('checkbox', { name: 'Select record retired' }));
	fireEvent.click(screen.getByRole('button', { name: 'Delete selected releases (2)' }));
	const dialog = await screen.findByRole('dialog', { name: 'Permanently delete 2 selected records and their files?' });
	expect(dialog.textContent).toContain('Rollback to the selected versions will no longer be available');
	expect(fetchMock).not.toHaveBeenCalled();
	fireEvent.click(within(dialog).getByRole('button', { name: 'Delete records and files' }));
	await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
	expectRequest(1, 'releases', { ids: ['failed-attempt', 'retired'], deleteRecords: true });
}, 15000);
