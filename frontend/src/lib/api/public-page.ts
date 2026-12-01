import { api, type ApiResult } from './client';
import type { components } from './schema';

export type PublicPageAppearance = components['schemas']['PublicPageAppearance'];

const path = '/api/v1/admin/public-page';

function readAppearance({ data, etag }: ApiResult<PublicPageAppearance>) {
	if (!etag) throw new Error('Missing public page appearance ETag');
	return { data, etag };
}

export async function getPublicPageAppearance(signal?: AbortSignal) {
	return readAppearance(await api<PublicPageAppearance>('GET', path, { signal }));
}

export async function putPublicPageAppearance(body: PublicPageAppearance, etag: string) {
	return readAppearance(await api<PublicPageAppearance>('PUT', path, { body, etag }));
}
