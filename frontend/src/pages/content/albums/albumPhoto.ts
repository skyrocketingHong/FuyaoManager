/**
 * How a photo entry is shown in the album list: which thumbnail fits a
 * slot, how camera settings read, and where a photo was taken.
 */
import type { AlbumPhotoEntry } from '../../../lib/api/management';
import type { ContentTarget } from '../../../lib/api/content';
import { getAlbumThumbnailUrl } from '../../../lib/api/management';
import { gcj02ToWgs84, wgs84ToGcj02, type GeoPoint } from '../../../lib/geo/coordinates';

/** The derivative widths a photo's variants come in, by slot. */
export type ThumbnailSize = 'row' | 'detail' | 'fullscreen';

const targetWidth: Record<ThumbnailSize, number> = { row: 120, detail: 960, fullscreen: Infinity };

/** The best variant for a slot: the smallest one at least that wide, else the largest. */
export function pickVariant(photo: AlbumPhotoEntry, size: ThumbnailSize) {
	const variants = (photo.variants ?? [])
		.filter((variant) => variant.path && variant.width && variant.width > 0)
		.sort((a, b) => (a.width ?? 0) - (b.width ?? 0));
	return variants.find((variant) => (variant.width ?? 0) >= targetWidth[size]) ?? variants.at(-1);
}

export function thumbnailUrl(target: ContentTarget, photo: AlbumPhotoEntry, size: ThumbnailSize): string {
	const variant = pickVariant(photo, size);
	return variant?.path ? getAlbumThumbnailUrl(target, variant.path) : '';
}

/** The photo's position as the camera recorded it, in WGS-84; null when it has none. */
export function photoPosition(photo: AlbumPhotoEntry): GeoPoint | null {
	const { latitude, longitude } = photo.gps ?? {};
	if (typeof latitude !== 'number' || typeof longitude !== 'number') return null;
	if (!(Math.abs(latitude) <= 90) || !(Math.abs(longitude) <= 180)) return null;
	// The indexer stores WGS-84; a document naming GCJ-02 is converted back.
	const point = { latitude, longitude };
	return photo.coordType === 'gcj02' ? gcj02ToWgs84(point) : point;
}

/** The photo's position as AMap plots it. */
export function photoMapPosition(photo: AlbumPhotoEntry): [number, number] | null {
	const position = photoPosition(photo);
	if (!position) return null;
	const gcj = wgs84ToGcj02(position);
	return [gcj.longitude, gcj.latitude];
}

const fixed = (value: number, digits: number) => Number(value.toFixed(digits)).toString();

/** Aperture as photographers write it: f/2.8, f/11. */
export function formatAperture(aperture: number): string {
	return `f/${fixed(aperture, 1)}`;
}

/** Focal length in millimetres, with the 35mm-equivalent in brackets when it differs. */
export function formatFocalLength(photo: AlbumPhotoEntry): string {
	if (photo.focalLength === undefined) return '';
	const mm = `${fixed(photo.focalLength, 1)}mm`;
	return photo.focalLengthIn35mm && photo.focalLengthIn35mm !== Math.round(photo.focalLength)
		? `${mm} (${photo.focalLengthIn35mm}mm equiv.)`
		: mm;
}

/** Exposure time: 1/250s below a second, otherwise seconds. */
export function formatExposure(seconds: number): string {
	return seconds >= 1 ? `${fixed(seconds, 1)}s` : `1/${Math.round(1 / seconds)}s`;
}

/** Exposure compensation in EV, signed. */
export function formatCompensation(ev: number): string {
	return `${ev > 0 ? '+' : ''}${fixed(ev, 1)} EV`;
}

/** A decimal position as degrees, minutes and seconds with a hemisphere. */
export function formatCoordinate(value: number, positive: string, negative: string): string {
	const hemi = value >= 0 ? positive : negative;
	const abs = Math.abs(value);
	const degrees = Math.floor(abs);
	const minutes = Math.floor((abs - degrees) * 60);
	const seconds = Math.round(((abs - degrees) * 60 - minutes) * 60 * 10) / 10;
	return `${degrees}°${minutes.toString().padStart(2, '0')}′${seconds}″${hemi}`;
}

export function formatPhotoCoordinates(photo: AlbumPhotoEntry): [latitude: string, longitude: string] | null {
	const position = photoPosition(photo);
	return position && [
		formatCoordinate(position.latitude, 'N', 'S'),
		formatCoordinate(position.longitude, 'E', 'W')
	];
}

export function photoCamera(photo: AlbumPhotoEntry): string {
	return [photo.make, photo.model].filter(Boolean).join(' ');
}

/** Every camera-setting fact a photo carries, in display order; empty facts are left out. */
export function cameraFacts(photo: AlbumPhotoEntry): { label: 'camera' | 'lens' | 'aperture' | 'exposure' | 'iso' | 'focal' | 'position' | 'altitude'; value: string }[] {
	const facts: { label: 'camera' | 'lens' | 'aperture' | 'exposure' | 'iso' | 'focal' | 'position' | 'altitude'; value: string }[] = [];
	const camera = photoCamera(photo);
	if (camera) facts.push({ label: 'camera', value: camera });
	if (photo.lensModel) facts.push({ label: 'lens', value: photo.lensModel });
	if (photo.aperture !== undefined) facts.push({ label: 'aperture', value: formatAperture(photo.aperture) });
	if (photo.exposureTime !== undefined) facts.push({ label: 'exposure', value: formatExposure(photo.exposureTime) });
	if (photo.iso) facts.push({ label: 'iso', value: `ISO ${photo.iso}` });
	const focal = formatFocalLength(photo);
	if (focal) facts.push({ label: 'focal', value: focal });
	const coordinates = formatPhotoCoordinates(photo);
	if (coordinates) facts.push({ label: 'position', value: coordinates.join(' ') });
	if (photo.altitude !== undefined) facts.push({ label: 'altitude', value: `${fixed(photo.altitude, 1)} m` });
	return facts;
}

/** The media filename displayed alongside a user-editable title. */
export function photoId(photo: AlbumPhotoEntry): string {
	return photo.filename;
}

/** A date-only value in the browser's calendar, for the list and the dialog. */
export function photoDate(photo: AlbumPhotoEntry): string {
	return photo.date?.slice(0, 10) ?? '';
}
