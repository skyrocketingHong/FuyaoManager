import { api, type ApiResult } from './client';
import type { components } from './schema';

export type PublicPageSettings = components['schemas']['PublicPageSettings'];

function publicPagePath(siteId: string) {
	return `/api/v1/sites/${encodeURIComponent(siteId)}/public-page`;
}

function readSettings({ data, etag }: ApiResult<PublicPageSettings>) {
	if (!etag) throw new Error('Missing public page settings ETag');
	return { data, etag };
}

export async function getPublicPageSettings(siteId: string, signal?: AbortSignal) {
	return readSettings(await api<PublicPageSettings>('GET', publicPagePath(siteId), { signal }));
}

export async function putPublicPageSettings(siteId: string, body: PublicPageSettings, etag: string) {
	return readSettings(await api<PublicPageSettings>('PUT', publicPagePath(siteId), { body, etag }));
}
