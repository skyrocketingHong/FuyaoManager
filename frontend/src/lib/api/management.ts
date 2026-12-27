/**
 * Typed business module over the generated OpenAPI schema. Every endpoint of
 * the management contract used by the admin console lives here; components
 * never call fetch directly.
 */
import { api, ApiError, setCsrfToken, type ApiResult } from './client';
import type { components } from './schema';
import { contentResourcePath, type ContentTarget } from './content';

export type User = components['schemas']['User'];
export type Site = components['schemas']['Site'];
export type SiteCreate = components['schemas']['SiteCreate'];
export type SiteSettings = components['schemas']['SiteSettings'];
export type SiteSettingsPatch = components['schemas']['SiteSettingsPatch'];
export type SessionInfo = components['schemas']['SessionInfo'];
export type CeremonyDone = components['schemas']['CeremonyDone'];
export type AuthCodeExchangeRequest = components['schemas']['AuthCodeExchangeRequest'];
export type Theme = components['schemas']['Theme'];
export type ThemeCatalog = components['schemas']['ThemeList'];
export type ThemeVersionReference = components['schemas']['ThemeVersionReference'];
export type SiteThemeSelection = components['schemas']['SiteThemeSelection'];
export type SiteThemeSelectionPut = components['schemas']['SiteThemeSelectionPut'];
export type BuildTask = components['schemas']['BuildTask'];
export type PreviewLink = components['schemas']['PreviewLink'];
export type Release = components['schemas']['Release'];
export type ReleaseCreate = components['schemas']['ReleaseCreate'];
export type Post = components['schemas']['Post'];
export type PostList = components['schemas']['PostList'];
export type Friend = components['schemas']['Friend'];
export type FriendsEnvelope = components['schemas']['FriendsEnvelope'];
export type SocialLink = components['schemas']['SocialLink'];
export type SocialLinksEnvelope = components['schemas']['SocialLinksEnvelope'];
export type SiteConfig = components['schemas']['SiteConfig'];
export type SiteEdgeState = components['schemas']['SiteEdgeState'];
export type SiteConfigEnvelope = components['schemas']['SiteConfigEnvelope'];
export type AlbumIndex = components['schemas']['AlbumIndexEnvelope']['index'];
export type AlbumPhotoEntry = components['schemas']['AlbumPhotoEntry'];
export type AlbumYear = components['schemas']['AlbumYearEnvelope']['year'];
export type MediaTask = components['schemas']['MediaTask'];
export type FootprintCity = components['schemas']['FootprintCity'];
export type FootprintPlace = components['schemas']['FootprintPlace'];
export type TravelRecord = components['schemas']['TravelRecord'];
export type FootprintsDoc = components['schemas']['FootprintsEnvelope']['footprints'];

export function siteRole(site: Site): 'owner' | 'editor' | 'viewer' {
	return site.role;
}

export function canEditSite(site: Site): boolean {
	return site.role === 'owner' || site.role === 'editor';
}

export async function fetchSession(): Promise<SessionInfo> {
	// The CSRF write happens in the session store only after its generation
	// guard accepts the read — a stale response must never touch the token
	// a newer login installed.
	const { data } = await api<SessionInfo>('GET', '/api/v1/session');
	return data;
}

/**
 * Redeems a CLI-issued one-time code (initialization or per-login) for a
 * fresh session; the CSRF token arrives with the signed-in user.
 */
export async function exchangeAuthCode(code: string): Promise<CeremonyDone> {
	const { data } = await api<CeremonyDone>('POST', '/api/v1/auth/exchange', { body: { code } });
	setCsrfToken(data.csrfToken);
	return data;
}

export async function logout(): Promise<void> {
	// The CSRF clear happens in the session store only when the sign-out's
	// generation guard accepts it — a late logout must not erase the token
	// of a session that raced past it.
	await api<void>('POST', '/api/v1/auth/logout', { body: {} });
}

export type CreationOptionsEnvelope = components['schemas']['CreationOptionsEnvelope'];
export type AssertionOptionsEnvelope = components['schemas']['AssertionOptionsEnvelope'];
export type CredentialCreationResponse = components['schemas']['CredentialCreationResponse'];
export type CredentialAssertionResponse = components['schemas']['CredentialAssertionResponse'];

/** Starts a discoverable-credential passkey login. */
export async function beginPasskeyLogin(): Promise<AssertionOptionsEnvelope> {
	const { data } = await api<AssertionOptionsEnvelope>('POST', '/api/v1/auth/login/options', {
		body: {}
	});
	return data;
}

/** Completes a passkey login; the server mints a fresh full session. */
export async function finishPasskeyLogin(
	assertion: CredentialAssertionResponse
): Promise<CeremonyDone> {
	const { data } = await api<CeremonyDone>('POST', '/api/v1/auth/login/verify', {
		body: assertion
	});
	setCsrfToken(data.csrfToken);
	return data;
}

/** Starts the session-bound passkey-binding ceremony (restricted or full session). */
export async function beginPasskeyBinding(): Promise<CreationOptionsEnvelope> {
	const { data } = await api<CreationOptionsEnvelope>(
		'POST',
		'/api/v1/auth/passkey/register/options',
		{ body: {} }
	);
	return data;
}

/** Completes the binding; the server rotates the session to a full one. */
export async function finishPasskeyBinding(
	attestation: CredentialCreationResponse
): Promise<CeremonyDone> {
	const { data } = await api<CeremonyDone>('POST', '/api/v1/auth/passkey/register/verify', {
		body: attestation
	});
	setCsrfToken(data.csrfToken);
	return data;
}

export async function updateAccountProfile(username: string): Promise<User> {
	const { data } = await api<User>('PATCH', '/api/v1/account/profile', { body: { username } });
	return data;
}

export async function listSites(): Promise<Site[]> {
	const { data } = await api<{ sites: Site[] }>('GET', '/api/v1/sites');
	return data.sites;
}

export async function createSite(body: SiteCreate): Promise<Site> {
	const { data } = await api<Site>('POST', '/api/v1/sites', { body });
	return data;
}

export async function provisionSite(siteId: string): Promise<Site> {
	const { data } = await api<Site>('POST', `/api/v1/sites/${siteId}/provision`, { body: {} });
	return data;
}

export async function putSiteVisibility(
	siteId: string,
	visibility: 'public' | 'private'
): Promise<Site> {
	const { data } = await api<Site>('PUT', `/api/v1/sites/${siteId}/visibility`, {
		body: { visibility }
	});
	return data;
}

export async function getSite(siteId: string, signal?: AbortSignal): Promise<Site> {
	const { data } = await api<Site>('GET', `/api/v1/sites/${siteId}`, { signal });
	return data;
}

export async function getSettings(
	siteId: string
): Promise<{ settings: SiteSettings; etag: string }> {
	const { data, etag } = await api<SiteSettings>('GET', `/api/v1/sites/${siteId}/settings`);
	if (etag === null) throw new Error('settings response missing ETag');
	return { settings: data, etag };
}

export async function updateSettings(
	siteId: string,
	patch: SiteSettingsPatch,
	etag: string
): Promise<{ settings: SiteSettings; etag: string }> {
	const { data, etag: newEtag } = await api<SiteSettings>(
		'PATCH',
		`/api/v1/sites/${siteId}/settings`,
		{ body: patch, etag }
	);
	if (newEtag === null) throw new Error('settings response missing ETag');
	return { settings: data, etag: newEtag };
}

// --- themes ---

export async function listThemeCatalog(signal?: AbortSignal): Promise<ThemeCatalog> {
	const { data } = await api<ThemeCatalog>('GET', '/api/v1/themes', { signal });
	return data;
}

export async function listThemes(signal?: AbortSignal): Promise<Theme[]> {
	return (await listThemeCatalog(signal)).themes;
}

export async function deleteThemeVersion(id: string): Promise<void> {
	await api<void>('DELETE', `/api/v1/themes/${encodeURIComponent(id)}`);
}

export async function getThemeVersionUsage(id: string, signal: AbortSignal): Promise<ThemeVersionReference[]> {
	const { data } = await api<{ references: ThemeVersionReference[] }>(
		'GET', `/api/v1/themes/${encodeURIComponent(id)}/usage`, { signal }
	);
	return data.references;
}

export function themeRemovalReferences(error: unknown): ThemeVersionReference[] | undefined {
	if (error instanceof ApiError && error.status === 409 && error.code === 'theme_in_use' &&
		Array.isArray(error.problem?.references)) {
		return error.problem.references as ThemeVersionReference[];
	}
}

export async function getSiteTheme(
	siteId: string
): Promise<{ selection: SiteThemeSelection; etag: string }> {
	const { data, etag } = await api<SiteThemeSelection>('GET', `/api/v1/sites/${siteId}/theme`);
	if (etag === null) throw new Error('theme selection response missing ETag');
	return { selection: data, etag };
}

export async function putSiteTheme(
	siteId: string,
	body: SiteThemeSelectionPut,
	etag: string
): Promise<{ selection: SiteThemeSelection; etag: string }> {
	const { data, etag: newEtag } = await api<SiteThemeSelection>(
		'PUT',
		`/api/v1/sites/${siteId}/theme`,
		{ body, etag }
	);
	if (newEtag === null) throw new Error('theme selection response missing ETag');
	return { selection: data, etag: newEtag };
}

// --- build-preview tasks ---

export async function createBuild(siteId: string, contentTarget?: import('./content-workflow').ContentTargetGuard, themeSelectionRevision?: number): Promise<BuildTask> {
	const { data } = await api<BuildTask>('POST', `/api/v1/sites/${siteId}/builds`, { body: { contentTarget, themeSelectionRevision } });
	return data;
}

export async function listBuilds(siteId: string, signal?: AbortSignal): Promise<BuildTask[]> {
	const { data } = await api<{ builds: BuildTask[] }>('GET', `/api/v1/sites/${siteId}/builds`, { signal });
	return data.builds;
}

export async function getBuild(siteId: string, buildId: string): Promise<BuildTask> {
	const { data } = await api<BuildTask>('GET', `/api/v1/sites/${siteId}/builds/${buildId}`);
	return data;
}

export async function createPreviewLink(siteId: string, buildId: string): Promise<PreviewLink> {
	const { data } = await api<PreviewLink>(
		'POST',
		`/api/v1/sites/${siteId}/builds/${buildId}/preview-links`,
		{ body: {} }
	);
	return data;
}

/** Closes the build's preview server-side: tokens revoked, listener and port released. */
export async function closePreviewLink(siteId: string, buildId: string): Promise<void> {
	await api<void>('POST', `/api/v1/sites/${siteId}/builds/${buildId}/preview-close`, { body: {} });
}

// --- releases ---

export async function createRelease(siteId: string, body: ReleaseCreate): Promise<Release> {
	const { data } = await api<Release>('POST', `/api/v1/sites/${siteId}/releases`, { body });
	return data;
}

export async function listReleases(siteId: string, signal?: AbortSignal): Promise<Release[]> {
	const { data } = await api<{ releases: Release[] }>('GET', `/api/v1/sites/${siteId}/releases`, { signal });
	return data.releases;
}

export async function getCurrentRelease(
	siteId: string,
	signal?: AbortSignal
): Promise<{ release: Release; originUrl: string }> {
	const { data } = await api<{ release: Release; originUrl: string }>(
		'GET',
		`/api/v1/sites/${siteId}/release`, { signal }
	);
	return data;
}

export async function rollbackRelease(siteId: string, releaseId: string): Promise<Release> {
	const { data } = await api<Release>(
		'POST',
		`/api/v1/sites/${siteId}/releases/${releaseId}/rollback`,
		{ body: {} }
	);
	return data;
}

// --- site content (single authority for the frozen-snapshot builds) ---

export interface PostTaxonomy {
	directories: { slug: string; title: string; postCount: number }[];
	categories: { name: string; postCount: number }[];
	categoryGroups?: {
		name: string;
		title: string;
		directory?: string;
		aliases: string[];
		postCount: number;
	}[];
	tags: { name: string; postCount: number }[];
	postCount: number;
	canEdit: boolean;
}

export async function getPostTaxonomy(
	siteId: ContentTarget,
	signal?: AbortSignal
): Promise<PostTaxonomy> {
	const { data } = await api<PostTaxonomy>(
		'GET',
		`${contentResourcePath(siteId, 'posts')}/taxonomy`,
		{ signal }
	);
	return data;
}

export type PostVocabulary = components['schemas']['PostVocabulary'];
export type PostVocabularyUpdate = components['schemas']['PostVocabularyUpdate'];
export type PostDirectoryDocument = components['schemas']['PostDirectoryDocument'];
export type PostMedia = components['schemas']['PostMedia'];
export type PostMediaList = components['schemas']['PostMediaList'];

export async function listPostMedia(
	target: ContentTarget,
	signal?: AbortSignal
): Promise<PostMediaList> {
	return (
		await api<PostMediaList>('GET', `${contentResourcePath(target, 'posts')}/media`, { signal })
	).data;
}

export function postMediaURL(target: ContentTarget, path: string): string {
	return `${contentResourcePath(target, 'posts')}/media/file?path=${encodeURIComponent(path)}`;
}

export function postPreviewImageURL(target: ContentTarget, source: string): string {
	const raw = source.split(/[?#]/, 1)[0];
	if (!raw.startsWith('/wp-content/uploads/') && !raw.startsWith('/images/')) return source;
	try {
		return postMediaURL(target, decodeURIComponent(raw));
	} catch {
		return postMediaURL(target, raw);
	}
}

export async function importPostMedia(
	target: ContentTarget,
	file: File,
	path?: string
): Promise<PostMedia> {
	const body = new FormData();
	body.append('file', file, file.name);
	if (path) body.append('path', path);
	return (
		await api<PostMedia>('POST', `${contentResourcePath(target, 'posts')}/media`, {
			body,
			multipart: true
		})
	).data;
}

export async function getPostDirectory(
	target: ContentTarget,
	slug: string
): Promise<{ directory: PostDirectoryDocument; etag: string }> {
	const { data, etag } = await api<PostDirectoryDocument>(
		'GET',
		`${contentResourcePath(target, 'posts')}/directories/${encodeURIComponent(slug)}`
	);
	if (!etag) throw new Error('Missing post directory ETag');
	return { directory: data, etag };
}

export async function putPostDirectory(
	target: ContentTarget,
	slug: string,
	title: string,
	etag: string
): Promise<{ directory: PostDirectoryDocument; etag: string }> {
	const result = await api<PostDirectoryDocument>(
		'PUT',
		`${contentResourcePath(target, 'posts')}/directories/${encodeURIComponent(slug)}`,
		{ body: { title }, etag }
	);
	if (!result.etag) throw new Error('Missing post directory ETag');
	return { directory: result.data, etag: result.etag };
}

export async function getPostVocabulary(
	target: ContentTarget,
	signal?: AbortSignal
): Promise<{ vocabulary: PostVocabulary; etag: string }> {
	const { data, etag } = await api<PostVocabulary>(
		'GET',
		`${contentResourcePath(target, 'posts')}/vocabulary`,
		{ signal }
	);
	if (!etag) throw new Error('Missing post vocabulary ETag');
	return { vocabulary: data, etag };
}

export async function deletePostCategory(target: ContentTarget, slug: string, etag: string): Promise<void> {
	await api<void>('DELETE', `${contentResourcePath(target, 'posts')}/directories/${encodeURIComponent(slug)}`, { etag });
}

export async function putPostVocabulary(
	target: ContentTarget,
	value: PostVocabularyUpdate,
	etag: string
): Promise<{ vocabulary: PostVocabulary; etag: string }> {
	const result = await api<PostVocabulary>(
		'PUT',
		`${contentResourcePath(target, 'posts')}/vocabulary`,
		{ body: value, etag }
	);
	if (!result.etag) throw new Error('Missing post vocabulary ETag');
	return { vocabulary: result.data, etag: result.etag };
}

export async function renamePostTag(
	target: ContentTarget,
	from: string,
	to: string | null,
	etag: string
): Promise<{ result: components['schemas']['PostTagRenameResult']; etag: string }> {
	const response = await api<components['schemas']['PostTagRenameResult']>(
		'POST', `${contentResourcePath(target, 'posts')}/tags/rename`, { body: { from, to }, etag }
	);
	if (!response.etag) throw new Error('Missing post vocabulary ETag');
	return { result: response.data, etag: response.etag };
}

export type PostListSort = { field: 'title' | 'status' | 'date' | 'tags'; direction: 'asc' | 'desc' };

export async function listPosts(
	siteId: ContentTarget,
	query: string,
	page: number,
	pageSize: number,
	order?: PostListSort
): Promise<PostList> {
	const { data } = await api<PostList>(
		'GET',
		`${contentResourcePath(siteId, 'posts')}?query=${encodeURIComponent(query)}&page=${page}&pageSize=${pageSize}${order ? `&sort=${order.field}&order=${order.direction}` : ''}`
	);
	return data;
}

export async function createPost(
	siteId: ContentTarget,
	post: Partial<Post>
): Promise<{ post: Post; etag: string }> {
	const { data, etag } = await api<Post>('POST', contentResourcePath(siteId, 'posts'), {
		body: post
	});
	if (etag === null) throw new Error('post response missing ETag');
	return { post: data, etag };
}

export async function getPost(
	siteId: ContentTarget,
	postPath: string
): Promise<{ post: Post; etag: string }> {
	const { data, etag } = await api<Post>(
		'GET',
		`${contentResourcePath(siteId, 'posts')}/${encodeURIComponent(postPath)}`
	);
	if (etag === null) throw new Error('post response missing ETag');
	return { post: data, etag };
}

export async function putPost(
	siteId: ContentTarget,
	postPath: string,
	post: Partial<Post>,
	etag: string
): Promise<{ post: Post; etag: string }> {
	const { data, etag: nextEtag } = await api<Post>(
		'PUT',
		`${contentResourcePath(siteId, 'posts')}/${encodeURIComponent(postPath)}`,
		{
			body: post,
			etag
		}
	);
	if (nextEtag === null) throw new Error('post response missing ETag');
	return { post: data, etag: nextEtag };
}

export async function deletePost(
	siteId: ContentTarget,
	postPath: string,
	etag: string
): Promise<void> {
	await api<void>(
		'DELETE',
		`${contentResourcePath(siteId, 'posts')}/${encodeURIComponent(postPath)}`,
		{
			etag
		}
	);
}

/** Editable documents carry a JSON checksum and a quoted HTTP precondition. */
function editableDocument<T extends { digest: string }>({ data, etag }: ApiResult<T>): T {
	if (!etag) throw new Error('Missing content ETag');
	return { ...data, digest: etag };
}

export async function getFriends(
	siteId: ContentTarget
): Promise<{ friends: FriendsEnvelope['friends']; digest: string }> {
	const data = editableDocument(await api<FriendsEnvelope>('GET', contentResourcePath(siteId, 'friends')));
	return { friends: data.friends, digest: data.digest };
}

export async function putFriends(
	siteId: ContentTarget,
	friends: FriendsEnvelope['friends'],
	digest: string
): Promise<FriendsEnvelope> {
	const data = editableDocument(await api<FriendsEnvelope>('PUT', contentResourcePath(siteId, 'friends'), {
		body: { friends },
		etag: digest
	}));
	return data;
}

export async function getSocialLinks(
	siteId: string
): Promise<{ links: SocialLink[]; digest: string }> {
	const data = editableDocument(await api<SocialLinksEnvelope>(
		'GET',
		`/api/v1/sites/${siteId}/content/social-links`
	));
	return { links: data.links, digest: data.digest };
}

export async function putSocialLinks(
	siteId: string,
	links: SocialLink[],
	digest: string
): Promise<SocialLinksEnvelope> {
	const data = editableDocument(await api<SocialLinksEnvelope>(
		'PUT',
		`/api/v1/sites/${siteId}/content/social-links`,
		{ body: { links }, etag: digest }
	));
	return data;
}

export async function getSiteConfig(siteId: string): Promise<{
	config: SiteConfig;
	amapSecurityCodeSet: boolean;
	effectiveOrigin: string;
	digest: string;
}> {
	const data = editableDocument(await api<SiteConfigEnvelope>('GET', `/api/v1/sites/${siteId}/site-config`));
	return {
		config: data.config,
		amapSecurityCodeSet: data.amapSecurityCodeSet ?? false,
		effectiveOrigin: data.effectiveOrigin ?? '',
		digest: data.digest
	};
}

/**
 * Saves the site configuration. secrets.amap.securityCode is write-only:
 * undefined keeps the stored value; an empty string clears it.
 */
export async function putSiteConfig(
	siteId: string,
	config: SiteConfig,
	digest: string,
	securityCode?: string
): Promise<SiteConfigEnvelope> {
	const body: Record<string, unknown> = { config };
	if (securityCode !== undefined) {
		body.secrets = { amap: { securityCode } };
	}
	const data = editableDocument(await api<SiteConfigEnvelope>('PUT', `/api/v1/sites/${siteId}/site-config`, {
		body: body as never,
		etag: digest
	}));
	return data;
}

// --- albums ---

// ASVS 1.2.2: use a scoped same-origin endpoint and encode only the variant path.
export function getAlbumThumbnailUrl(target: ContentTarget, path: string): string {
	return `${contentResourcePath(target, 'albums')}/thumbnail?${new URLSearchParams({ path })}`;
}

export async function getAlbums(
	siteId: ContentTarget,
	signal?: AbortSignal
): Promise<{ index: AlbumIndex; digest: string }> {
	const { data } = await api<{ index: AlbumIndex; digest: string }>(
		'GET',
		contentResourcePath(siteId, 'albums'),
		{ signal }
	);
	return data;
}

export async function getAlbumYear(
	siteId: ContentTarget,
	year: string,
	signal?: AbortSignal
): Promise<{ year: AlbumYear; digest: string }> {
	const data = editableDocument(await api<{ year: AlbumYear; digest: string }>(
		'GET',
		`${contentResourcePath(siteId, 'albums')}/${encodeURIComponent(year)}`,
		{ signal }
	));
	return data;
}

export async function putAlbumYear(
	siteId: ContentTarget,
	year: string,
	photos: components['schemas']['AlbumYearEdit']['photos'],
	digest: string,
	title = '',
	cover = ''
): Promise<{ year: AlbumYear; digest: string }> {
	const data = editableDocument(await api<{ year: AlbumYear; digest: string }>(
		'PUT',
		`${contentResourcePath(siteId, 'albums')}/${encodeURIComponent(year)}`,
		{ body: { title, cover, photos }, etag: digest }
	));
	return data;
}

/** Uploads one original; the returned task id tracks EXIF/thumbnail processing. */
export async function uploadAlbumPhoto(
	siteId: ContentTarget,
	file: File,
	options?: { uploadId: string; signal: AbortSignal; onProgress: (percent: number) => void }
): Promise<{ path: string; taskId: string }> {
	const form = new FormData();
	form.append('file', file);
	if (options) form.append('uploadId', options.uploadId);
	const { data } = await api<{ path: string; taskId: string }>(
		'POST',
		`${contentResourcePath(siteId, 'albums')}/photos`,
		{ body: form, multipart: true, signal: options?.signal, onProgress: options?.onProgress }
	);
	return data;
}

export async function getAlbumUpload(siteId: ContentTarget, uploadId: string, signal: AbortSignal) {
	return (await api<components['schemas']['MediaTaskList']>(
		'GET',
		`${contentResourcePath(siteId, 'albums')}/tasks?uploadId=${encodeURIComponent(uploadId)}`,
		{ signal }
	)).data;
}

export async function processAlbums(siteId: ContentTarget): Promise<{ taskId: string }> {
	const { data } = await api<{ taskId: string }>(
		'POST',
		`${contentResourcePath(siteId, 'albums')}/process`,
		{
			body: {}
		}
	);
	return data;
}

export async function listMediaTasks(siteId: ContentTarget, signal?: AbortSignal): Promise<MediaTask[]> {
	const { data } = await api<{ tasks: MediaTask[] }>(
		'GET',
		`${contentResourcePath(siteId, 'albums')}/tasks`,
		{ signal }
	);
	return data.tasks;
}

export async function deleteAlbumPhoto(
	siteId: ContentTarget,
	year: string,
	filename: string,
	digest: string,
	mode: 'delete' | 'detach' = 'delete'
): Promise<void> {
	await api<void>(
		'DELETE',
		`${contentResourcePath(siteId, 'albums')}/${encodeURIComponent(year)}/${encodeURIComponent(filename)}?mode=${mode}`,
		{
			etag: digest
		}
	);
}

// --- footprints ---

export async function getFootprints(
	siteId: ContentTarget
): Promise<{ footprints: FootprintsDoc; digest: string }> {
	const data = editableDocument(await api<{ footprints: FootprintsDoc; digest: string }>(
		'GET',
		contentResourcePath(siteId, 'footprints')
	));
	return data;
}

export async function putFootprints(
	siteId: ContentTarget,
	footprints: FootprintsDoc,
	digest: string
): Promise<{ footprints: FootprintsDoc; digest: string }> {
	const data = editableDocument(await api<{ footprints: FootprintsDoc; digest: string }>(
		'PUT',
		contentResourcePath(siteId, 'footprints'),
		{ body: { footprints }, etag: digest }
	));
	return data;
}

// --- managed edge entry ---

export async function getSiteEdge(siteId: string, signal?: AbortSignal): Promise<SiteEdgeState> {
	const { data } = await api<SiteEdgeState>('GET', `/api/v1/sites/${siteId}/edge`, { signal });
	return data;
}

/** Re-runs render + validate + reload for the managed snippet. */
export async function reapplySiteEdge(siteId: string): Promise<void> {
	await api<void>('POST', `/api/v1/sites/${siteId}/edge/reapply`, { body: {} });
}
