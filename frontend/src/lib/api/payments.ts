import { api } from './client';
import type { components } from './schema';

export type Payment = components['schemas']['Payment'];
type Document = components['schemas']['PaymentsEnvelope'];

export async function paymentDocument(siteId: string, update?: Document) {
	const { data, etag } = await api<Document>(
		update ? 'PUT' : 'GET',
		`/api/v1/sites/${encodeURIComponent(siteId)}/content/payments`,
		update ? { body: { payments: update.payments }, etag: update.digest } : {}
	);
	if (!etag) throw new Error('Missing payment ETag');
	return { ...data, digest: etag };
}
