// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App, ConfigProvider } from 'antd';
import { setLocale } from '../../../../../../frontend/src/lib/i18n/index';
import TravelEditor from '../../../../../../frontend/src/pages/content/footprints/TravelEditor';
import type { TravelRecord } from '../../../../../../frontend/src/lib/api/management';

vi.mock('../../../../../../frontend/src/lib/api/management', () => ({
	getAlbums: async () => ({ index: { years: [2026] } }),
	getAlbumYear: async () => ({
		year: { photos: [{ uuid: 'photo', filename: 'summer', title: 'Harbour' }] }
	}),
	listPosts: async () => ({
		posts: [{ id: 'article', draft: true, title: 'Private article' }],
		total: 1
	})
}));
afterEach(cleanup);

it('keeps missing references editable and creates private drafts without touching associated media', async () => {
	setLocale('en-US');
	const original: TravelRecord = {
		id: 'summer',
		start: '2026-05-18',
		end: '2026-05-21',
		title: { zh: '山', en: 'Hill' },
		published: true,
		photos: ['photo'],
		places: [],
		posts: ['article']
	};
	const change = vi.fn(),
		dirty = vi.fn();
	render(
		<ConfigProvider theme={{ token: { motion: false } }}>
			<App>
				<TravelEditor
					target="site"
					cities={[]}
					trips={[original]}
					disabled={false}
					onChange={change}
					onDirty={dirty}
				/>
			</App>
		</ConfigProvider>
	);
	fireEvent.click(screen.getByText('Trips'));
	const panel = within(await screen.findByRole('dialog'));
	fireEvent.click(await panel.findByText('Hill'));
	await panel.findByText('Harbour');
	expect(panel.queryByText('Private article')).toBeNull();
	expect(panel.getByText('Unavailable reference')).toBeDefined();
	fireEvent.click(panel.getByText('Cancel'));
	fireEvent.click(await panel.findByText('Add trip'));
	fireEvent.change(panel.getByLabelText('English name'), { target: { value: 'Sea' } });
	fireEvent.change(panel.getByLabelText('Chinese name'), { target: { value: '海' } });
	expect(dirty).toHaveBeenLastCalledWith(true);
	fireEvent.click(panel.getByText('Apply to draft'));
	await waitFor(() => expect(change).toHaveBeenCalledOnce());
	expect(change.mock.calls[0][0]).toEqual(
		expect.arrayContaining([
			original,
			expect.objectContaining({ published: false, title: { zh: '海', en: 'Sea' } })
		])
	);
});
