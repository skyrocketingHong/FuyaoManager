import type { Post } from '../../../lib/api/management';

/** The @ prefix distinguishes a slug from old IDs and static API endpoints. */
export function postRouteKey(post: Post): string {
	return post.id ? `@${post.slug}` : post.path;
}
