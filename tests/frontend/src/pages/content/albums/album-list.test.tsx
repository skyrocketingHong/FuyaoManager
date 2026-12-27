// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App as AntApp, ConfigProvider } from 'antd';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { ContentScopeProvider } from '../../../../../../frontend/src/components/ContentScopeProvider';
import { PageHeaderProvider, usePageHeaderContent } from 'manager-ui/forms';
import AlbumsPage from '../../../../../../frontend/src/pages/content/albums/AlbumsPage';
import * as content from '../../../../../../frontend/src/lib/api/management';
import * as service from '../../../../../../frontend/src/lib/api/content';
import { ApiError } from '../../../../../../frontend/src/lib/api/client';
import { setLocale } from '../../../../../../frontend/src/lib/i18n/index';
import { formatAperture, formatExposure, formatFocalLength, formatCoordinate, photoPosition } from '../../../../../../frontend/src/pages/content/albums/albumPhoto';
import { wgs84ToGcj02, gcj02ToWgs84 } from '../../../../../../frontend/src/lib/geo/coordinates';

const sessionState = vi.hoisted(() => ({ snapshot: {} as object }));
vi.mock('../../../../../../frontend/src/lib/session/index', () => ({
	subscribeSession: () => () => undefined,
	sessionSnapshot: () => sessionState.snapshot,
	loadSession: vi.fn()
}));
vi.mock('../../../../../../frontend/src/lib/api/management', async (original) => ({
	...(await original<typeof content>()),
	getAlbums: vi.fn(),
	getAlbumYear: vi.fn(),
	putAlbumYear: vi.fn(),
	uploadAlbumPhoto: vi.fn(),
	listMediaTasks: vi.fn(),
	processAlbums: vi.fn()
}));
vi.mock('../../../../../../frontend/src/lib/api/content', async (original) => ({
	...(await original<typeof service>()),
	getPlatformContent: vi.fn(),
	describePhoto: vi.fn(),
	draftPost: vi.fn()
}));

const photo = {
	filename: 'a1b2c3d4e5', path: '2025/03/a1b2c3d4e5.jpg', title: 'Harbour', date: '2025-03-14T08:31:00Z',
	coordType: 'wgs84', make: 'FUJIFILM', model: 'X-T5', lensModel: 'XF23mmF2 R LM WR',
	width: 6240, height: 4160, aperture: 2, exposureTime: 0.004, iso: 320, focalLength: 23, focalLengthIn35mm: 35,
	gps: { latitude: 31.2304, longitude: 121.4737 }, altitude: 4.5,
	variants: [{ path: '2025/03/a1b2c3d4e5 120.webp', width: 120, height: 80, type: 'image/webp' }]
};
function AlbumControls() {
	const header=usePageHeaderContent();
	return <div>{header?.content}{header?.actions}</div>;
}

function mount(withControls = false) {
	const router = createMemoryRouter([{ path: '*', element: (
		<ConfigProvider theme={{ token: { motion: false } }}>
			<AntApp>
				<PageHeaderProvider scope="albums">
					{withControls && <AlbumControls />}
					<ContentScopeProvider resource="albums"><AlbumsPage /></ContentScopeProvider>
				</PageHeaderProvider>
			</AntApp>
		</ConfigProvider>
	) }], { initialEntries: ['/content/albums?year=2025'] });
	return render(<RouterProvider router={router} />);
}
beforeEach(() => {
	vi.stubEnv('NODE_ENV', 'development');
	vi.clearAllMocks();
	localStorage.clear();
	setLocale('en-US');
	sessionState.snapshot = { status: 'authenticated', user: { id: 'admin', platformRole: 'admin' }, platformInitialized: true };
	vi.mocked(service.getPlatformContent).mockResolvedValue({ canEdit: true, counts: { posts: 0, albums: 1, photos: 1, places: 0, friends: 0 }, amap: { browserKey: '' } });
	vi.mocked(content.getAlbums).mockResolvedValue({ index: { schemaVersion: 1, years: [2025], totalPhotos: 1, devices: [] }, digest: '"index"' });
	vi.mocked(content.getAlbumYear).mockResolvedValue({ year: { year: 2025, photos: [photo] }, digest: '"year"' });
	vi.mocked(content.listMediaTasks).mockResolvedValue([]);
});
afterEach(() => { cleanup(); vi.unstubAllEnvs(); });

it('lists each photo with its ID, date, camera, settings and position', async () => {
	mount();
	const open = await screen.findByRole('button', { name: 'Open photo Harbour' });
	expect(screen.getByRole('button', { name: 'Open Harbour in the lightbox' }).querySelector('img')?.getAttribute('src')).toBe('/api/v1/content/albums/thumbnail?path=2025%2F03%2Fa1b2c3d4e5+120.webp');
	const row = open.closest('tr')!;
	// The ID is the file name the indexer gave the photo.
	expect(within(row).getByText('a1b2c3d4e5')).toBeTruthy();
	expect(within(row).getByText('2025-03-14')).toBeTruthy();
	expect(within(row).getByText('FUJIFILM X-T5')).toBeTruthy();
	const [settings, coordinates] = row.querySelectorAll('.album-reading');
	expect(Array.from(settings.children, (line) => line.textContent)).toEqual([
		'f/2', '1/250s', 'ISO 320', '23mm (35mm equiv.)'
	]);
	// Position is WGS-84 as recorded, in degrees, minutes and seconds.
	expect(Array.from(coordinates.children, (line) => line.textContent)).toEqual([
		'31°13′49.4″N', '121°28′25.3″E'
	]);
	// No map key for the scope: the panel says the key is not configured.
	const map = screen.getByRole('region', { name: 'Photo locations' });
	expect(within(map).getByText('No map key is configured, so photo locations cannot be shown on a map.')).toBeTruthy();
});

it('restores the clickable placeholder photo after clearing a filter with no matches', async () => {
	vi.mocked(content.getAlbumYear).mockResolvedValue({
		year: { year: 2025, photos: [{ ...photo, variants: [] }] },
		digest: '"year"'
	});
	mount(true);
	const label = 'Open Harbour in the lightbox';
	expect((await screen.findByRole('button', { name: label })).querySelector('img')).toBeNull();

	fireEvent.change(screen.getByRole('textbox', { name: 'Search photos' }), { target: { value: 'unmatched' } });
	await screen.findByText('No photos match your search.');
	expect(screen.queryByRole('button', { name: label })).toBeNull();
	fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
	const restored = await screen.findByRole('button', { name: label });
	expect((restored as HTMLButtonElement).disabled).toBe(false);
	expect(restored.querySelector('img')).toBeNull();
});

it('shows the camera facts and the ID in the photo dialog', async () => {
	mount();
	fireEvent.click(await screen.findByRole('button', { name: 'Open photo Harbour' }));
	const dialog = await screen.findByRole('dialog', { name: 'Edit photo' });
	const facts = within(dialog);
	expect(facts.getByText('a1b2c3d4e5')).toBeTruthy();
	expect(facts.getByText('XF23mmF2 R LM WR')).toBeTruthy();
	for (const value of ['f/2', '31°13′49.4″N 121°28′25.3″E', '4.5 m']) {
		expect(facts.getByText(value).classList.contains('album-reading')).toBe(true);
	}
});

it('plots photos on the map only when the scope has a map key', async () => {
	vi.mocked(service.getPlatformContent).mockResolvedValue({ canEdit: true, counts: { posts: 0, albums: 1, photos: 1, places: 0, friends: 0 }, amap: { browserKey: 'key' } });
	mount();
	await screen.findByRole('region', { name: 'Photo locations' });
});

it('formats camera settings the way photographers write them', () => {
	expect(formatAperture(2.8)).toBe('f/2.8');
	expect(formatAperture(11)).toBe('f/11');
	expect(formatExposure(1 / 250)).toBe('1/250s');
	expect(formatExposure(2.5)).toBe('2.5s');
	expect(formatFocalLength({ ...photo, focalLengthIn35mm: undefined })).toBe('23mm');
	expect(formatFocalLength({ ...photo, focalLength: 35, focalLengthIn35mm: 35 })).toBe('35mm');
	// Seconds keep a tenth, so a position reads the same to about three metres.
	expect(formatCoordinate(31.2304, 'N', 'S')).toBe('31°13′49.4″N');
	expect(formatCoordinate(-121.4737, 'E', 'W')).toBe('121°28′25.3″W');
	expect(formatCoordinate(0, 'N', 'S')).toBe('0°00′0″N');
	expect(photoPosition({ ...photo, gps: undefined })).toBeNull();
	expect(photoPosition({ ...photo, gps: { latitude: 91, longitude: 0 } })).toBeNull();
});

it('converts photo positions between WGS-84 and GCJ-02 and leaves the rest of the world alone', () => {
	const shanghai = { latitude: 31.2304, longitude: 121.4737 };
	const gcj = wgs84ToGcj02(shanghai);
	// The offset is a few hundred metres and never nil inside mainland China.
	expect(Math.abs(gcj.latitude - shanghai.latitude)).toBeGreaterThan(1e-4);
	expect(Math.abs(gcj.latitude - shanghai.latitude)).toBeLessThan(0.01);
	expect(Math.abs(gcj.longitude - shanghai.longitude)).toBeLessThan(0.01);
	// Converting back recovers the original to within a centimetre.
	const back = gcj02ToWgs84(gcj);
	expect(Math.abs(back.latitude - shanghai.latitude)).toBeLessThan(1e-6);
	expect(Math.abs(back.longitude - shanghai.longitude)).toBeLessThan(1e-6);
	// Hong Kong is outside the offset area and stays as recorded.
	const hongKong = { latitude: 22.3193, longitude: 114.1694 };
	expect(wgs84ToGcj02(hongKong)).toEqual(hongKong);
	const london = { latitude: 51.5074, longitude: -0.1278 };
	expect(wgs84ToGcj02(london)).toEqual(london);
});

it('fills the photo fields from the model and leaves applying to the administrator', async () => {
	vi.mocked(service.describePhoto).mockResolvedValue({ title: 'Harbour at dawn', description: 'Boats resting beside a quay in low light.', alt: 'Moored boats at a stone quay' });
	mount();
	fireEvent.click(await screen.findByRole('button', { name: 'Open photo Harbour' }));
	const dialog = await screen.findByRole('dialog', { name: 'Edit photo' });
	fireEvent.click(within(dialog).getByRole('button', { name: 'Generate with AI' }));
	await waitFor(() => expect(service.describePhoto).toHaveBeenCalledWith('2025', 'a1b2c3d4e5'));
	await waitFor(() => expect((within(dialog).getByRole('textbox', { name: 'Title' }) as HTMLInputElement).value).toBe('Harbour at dawn'));
	expect((within(dialog).getByRole('textbox', { name: 'Description' }) as HTMLTextAreaElement).value).toBe('Boats resting beside a quay in low light.');
	// Nothing is saved by the button: the draft waits for Apply changes.
	expect(content.putAlbumYear).not.toHaveBeenCalled();
});

it('shows the model failure next to the button', async () => {
	vi.mocked(service.describePhoto).mockRejectedValue(new ApiError(503, 'ai_unconfigured', 'No model is configured for the platform. Set one in Platform settings.', null));
	mount();
	fireEvent.click(await screen.findByRole('button', { name: 'Open photo Harbour' }));
	const dialog = await screen.findByRole('dialog', { name: 'Edit photo' });
	fireEvent.click(within(dialog).getByRole('button', { name: 'Generate with AI' }));
	await within(dialog).findByText('No model is configured for the platform.');
	expect(within(dialog).getByRole('link', { name: 'AI service' }).getAttribute('href')).toBe('/integrations?tab=ai');
	expect((within(dialog).getByRole('textbox', { name: 'Title' }) as HTMLInputElement).value).toBe('Harbour');
});

it('edits only selected photos as a draft and keeps unselected fields untouched', async () => {
 const year={year:2025,photos:[photo,{...photo,filename:'other',title:'Other'}]};
 vi.mocked(content.getAlbumYear).mockResolvedValue({year,digest:'"year"'});
 mount(true);
 fireEvent.click(await screen.findByLabelText('Select Harbour'));
 fireEvent.click(await screen.findByText('Edit selected (1)'));
 const batch=within(await screen.findByRole('dialog'));
 fireEvent.change(batch.getByLabelText('Place name'),{target:{value:'Pier'}});
 fireEvent.click(batch.getByText('Apply changes'));
 await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull());
 expect(content.putAlbumYear).not.toHaveBeenCalled();
 expect((screen.getByLabelText('Select Harbour') as HTMLInputElement).checked).toBe(false);
 vi.mocked(content.putAlbumYear).mockResolvedValue({year,digest:'"next"'});
 fireEvent.click(screen.getByText('Save'));
 await waitFor(()=>expect(content.putAlbumYear).toHaveBeenCalledOnce());
 const [selected, untouched]=vi.mocked(content.putAlbumYear).mock.calls[0][2];
 expect(selected.location).toBe('Pier');
 expect(untouched.location).toBeUndefined();
});
