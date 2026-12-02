// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { AlbumLightbox, AlbumLightboxTrigger } from '../../../../../../frontend/src/pages/content/albums/AlbumLightbox';
import { setLocale } from '../../../../../../frontend/src/lib/i18n/index';

const photos = [
	{ filename: 'a.jpg', path: '2025/a.jpg', title: 'Shore', alt: 'Boats', model: 'X-T5',
		variants: [{ width: 120, height: 80, path: 'a-small.webp' }, { width: 1600, height: 1067, path: 'a-large.webp' }] },
	{ filename: 'b.jpg', path: '2025/b.jpg', title: 'Hill', variants: [] }
];
const platform = { type: 'platform' } as const;

function gallery(target: typeof platform | string = platform) {
	render(<AlbumLightbox photos={photos} target={target}>
		{photos.map((photo) => <AlbumLightboxTrigger key={photo.filename} photo={photo} target={target} />)}
	</AlbumLightbox>);
}
// jsdom has no Web Animations API. Ramka waits for active transitions before unmounting.
const originalAnimations = Object.getOwnPropertyDescriptor(Element.prototype, 'getAnimations');
beforeAll(() => Object.defineProperty(Element.prototype, 'getAnimations', { configurable: true, value: () => [] }));
afterAll(() => {
	if (originalAnimations) Object.defineProperty(Element.prototype, 'getAnimations', originalAnimations);
	else Reflect.deleteProperty(Element.prototype, 'getAnimations');
});
beforeEach(() => {
	setLocale('en-US');
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it('opens the chosen photo, uses a scoped large derivative and keeps navigation available if another image is missing', async () => {
	gallery('site-a');
	const trigger = screen.getByRole('button', { name: 'Open Shore in the lightbox' });
	fireEvent.click(trigger);
	const viewer = await screen.findByRole('dialog', { name: 'Photo lightbox' });
	expect(within(viewer).getByAltText('Boats').getAttribute('src')).toBe('/api/v1/sites/site-a/albums/thumbnail?path=a-large.webp');
	fireEvent.click(within(viewer).getByRole('button', { name: 'Use a dark background' }));
	expect(within(viewer).getByRole('button', { name: 'Use a light background' })).toBeTruthy();
	fireEvent.click(within(viewer).getByRole('tab', { name: 'Hill' }));
	await waitFor(() => expect(within(viewer).getByRole('tab', { name: 'Hill' }).getAttribute('aria-selected')).toBe('true'));
	expect(within(viewer).getByRole('status').textContent).toBe('The preview is unavailable.');
	fireEvent.click(within(viewer).getByRole('button', { name: 'Close' }));
	await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});

it('opens a nonfirst image and dismisses mobile details before the viewer', async () => {
	const match = window.matchMedia.bind(window);
	vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({ ...match(query), matches: query === '(max-width: 700px)' }));
	gallery();
	fireEvent.click(screen.getByRole('button', { name: 'Open Hill in the lightbox' }));
	const viewer = await screen.findByRole('dialog', { name: 'Photo lightbox' });
	expect(within(viewer).getByRole('tab', { name: 'Hill' }).getAttribute('aria-selected')).toBe('true');
	const details = within(viewer).getByRole('button', { name: 'Details' });
	fireEvent.click(details);
	expect(within(viewer).getByRole('region', { name: 'Photo details' }).textContent).toBe('Hill');
	fireEvent.keyDown(details, { key: 'Escape' });
	expect(details.getAttribute('aria-expanded')).toBe('false');
	expect(screen.getByRole('dialog')).toBe(viewer);
	fireEvent.keyDown(viewer, { key: 'Escape' });
	await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});
