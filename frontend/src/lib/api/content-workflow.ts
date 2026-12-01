import { api } from './client';
import { contentResources, type ContentResource, type ContentTarget } from './content';
import type { Post } from './management';
import type { components } from './schema';

export type ContentImpactSite = components['schemas']['ContentImpactSite'];
export type PostRevisionSummary = components['schemas']['PostRevisionSummary'];

export interface ContentTargetGuard {
	resource: ContentResource;
	scope: 'platform' | 'independent';
	postId?: string;
	digest: string;
}

const targetFields = ['resource', 'scope', 'postId', 'digest'] as const;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseContentTarget(params: URLSearchParams): ContentTargetGuard | null | undefined {
	if (!targetFields.some((field) => params.has(field))) return undefined;
	if (targetFields.some((field) => params.getAll(field).length > 1)) return null;
	const resource = contentResources.find((item) => item === params.get('resource'));
	const scope = params.get('scope');
	const digest = params.get('digest');
	const postId = params.get('postId');
	if (!resource || (scope !== 'platform' && scope !== 'independent') || !digest || !/^sha256:[a-f0-9]{64}$/.test(digest)) return null;
	if (postId !== null && (resource !== 'posts' || !uuid.test(postId))) return null;
	return { resource, scope, digest, ...(postId ? { postId } : {}) };
}

export function contentTargetSearch(site: ContentImpactSite, resource: ContentResource, postId?: string) {
	if (!site.currentDigest) return undefined;
	const params = new URLSearchParams({ resource, scope: site.scope, digest: site.currentDigest });
	if (postId) params.set('postId', postId);
	return parseContentTarget(params) ? `?${params}` : undefined;
}

function contentBase(target: ContentTarget) {
	return typeof target === 'string' ? `/api/v1/sites/${encodeURIComponent(target)}/content` : '/api/v1/content';
}

export async function getContentImpact(
	target: ContentTarget, resource: ContentResource, postId: string | undefined, signal: AbortSignal
) {
	const query = postId ? `?${new URLSearchParams({ postId })}` : '';
	const { data } = await api<{ sites: ContentImpactSite[] }>('GET', `${contentBase(target)}/impact/${resource}${query}`, { signal });
	return data.sites;
}

function revisionsPath(target: ContentTarget, postId: string) {
	return `${contentBase(target)}/post-revisions/${encodeURIComponent(postId)}`;
}

export async function getPostRevisions(target: ContentTarget, postId: string, signal: AbortSignal) {
	const { data } = await api<{ revisions: PostRevisionSummary[] }>('GET', revisionsPath(target, postId), { signal });
	return data.revisions;
}

export async function getPostRevision(target: ContentTarget, postId: string, revisionId: string, signal: AbortSignal) {
	const path = `${revisionsPath(target, postId)}/${encodeURIComponent(revisionId)}`;
	const { data } = await api<{ post: Post }>('GET', path, { signal });
	return data.post;
}
