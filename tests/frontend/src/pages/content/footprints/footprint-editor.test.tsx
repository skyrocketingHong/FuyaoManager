// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ConfigProvider } from 'antd';
import { setLocale } from '../../../../../../frontend/src/lib/i18n/index';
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
