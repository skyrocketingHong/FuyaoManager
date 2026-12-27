// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App, ConfigProvider } from 'antd';
import { setLocale } from '../../../../../../frontend/src/lib/i18n/index';
import FootprintTransfer from '../../../../../../frontend/src/pages/content/footprints/FootprintTransfer';
import FootprintEditorDialog from '../../../../../../frontend/src/pages/content/footprints/FootprintEditorDialog';

afterEach(cleanup);

it('keeps valid return dates in the draft, rejects impossible and repeated days and lets the user clear history', async () => {
	setLocale('en-US');
	const apply = vi.fn();
	render(<ConfigProvider theme={{ token: { motion: false } }}>
		<FootprintEditorDialog open title="Edit" record={{
			id: 'lake', name: { zh: '西湖', en: 'West Lake' }, type: 'spot',
			visitDate: '20240501', coordinates: { lat: 30.23, lng: 120.14 }
		}} onApply={apply} onClose={vi.fn()} afterClose={vi.fn()} onDirty={vi.fn()} hasDuplicateId={() => false} />
	</ConfigProvider>);
	const dialog = within(await screen.findByRole('dialog'));
	fireEvent.change(dialog.getByLabelText('Category'), { target: { value: 'Lake' } });
	fireEvent.click(dialog.getByText('Add another visit'));
	const date = await dialog.findByLabelText(/Return date/);
	const save = dialog.getByText('Apply to draft');
	fireEvent.change(date, { target: { value: '20250229' } });
	fireEvent.click(save);
	await dialog.findByText('Enter the date as YYYYMMDD.');
	fireEvent.change(date, { target: { value: '20240501' } });
	fireEvent.click(save);
	await dialog.findByText('Each visit needs a different date.');
	expect(apply).not.toHaveBeenCalled();
	fireEvent.change(date, { target: { value: '20250501' } });
	fireEvent.click(save);
	await waitFor(() => expect(apply).toHaveBeenCalledWith(expect.objectContaining({
		category: 'Lake', visits: [expect.objectContaining({ date: '20250501' })]
	})));
	fireEvent.click(dialog.getByText('Remove visit'));
	fireEvent.click(save);
	await waitFor(() => expect(apply).toHaveBeenLastCalledWith(expect.objectContaining({ visits: [] })));
});

function openTransfer() {
	setLocale('en-US');
	const onApply = vi.fn();
	const onDirty = vi.fn();
	const view = render(<ConfigProvider theme={{ token: { motion: false } }}><App>
		<FootprintTransfer current={{ cities: [], trips: [] }} disabled={false} onDirty={onDirty}
			onClose={vi.fn()} onApply={onApply} />
	</App></ConfigProvider>);
	const file = screen.getByLabelText('Open JSON or YAML', { selector: 'input' });
	return { onApply, onDirty, file, unmount: view.unmount };
}

const cityFile = JSON.stringify([{
	id: 'hz', category: '城市', name: '杭州', nameEn: 'Hangzhou',
	visitDate: '2024-05-01', coordinates: [120.15, 30.27]
}]);

it('requires explicit coordinates and confirmation before applying the file as a draft', async () => {
	const { onApply, file } = openTransfer();
	fireEvent.change(file, { target: { files: [{ size: cityFile.length, text: async () => cityFile }] } });
	await screen.findByDisplayValue('Hangzhou');
	const apply = screen.getByRole('button', { name: 'Apply to draft' });
	expect(apply.hasAttribute('disabled')).toBe(true);
	fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Coordinate system of the file' }));
	fireEvent.click(await screen.findByText('GCJ-02', { selector: '.ant-select-item-option-content' }));
	await screen.findByText('1 new · 0 changed · 0 conflicts · 0 unchanged');
	expect(onApply).not.toHaveBeenCalled();
	fireEvent.click(apply);
	expect(onApply).toHaveBeenCalledWith({
		cities: [expect.objectContaining({ id: 'hz', visitDate: '20240501' })], trips: []
	});
});

it('drops a late file read after the original content scope unmounts', async () => {
	const { onDirty, file, unmount } = openTransfer();
	let resolve!: (value: string) => void;
	const promise = new Promise<string>((finish) => { resolve = finish; });
	fireEvent.change(file, { target: { files: [{ size: cityFile.length, text: () => promise }] } });
	unmount();
	resolve(cityFile);
	await promise;
	expect(onDirty).not.toHaveBeenCalledWith(true);
});
