import { i18nSnapshot, t, type MessageKey } from '../i18n/index';
import { formatTime } from '../time/index';
import type { Site } from '../api/management';
import type { ContentCounts } from '../api/content';
import type { ContentStatisticItem } from 'manager-ui/indicators';

export function timeText(value: string | null): string {
	if (!value) return t('admin.never');
	return formatTime(value);
}

const siteKindLabels: Record<NonNullable<Site['kind']>, MessageKey> = {
	theme: 'nav.theme',
	public_page: 'nav.publicPage',
	static: 'caddy.static',
	redirect: 'caddy.redirect',
	reverse_proxy: 'caddy.proxy',
	unsupported: 'caddy.complex'
};

export function siteKindText(kind: Site['kind']): string {
	return t(siteKindLabels[kind ?? 'theme'] ?? 'caddy.complex');
}

// Same action-label lookup pattern as robot-platform's
// modules/frontend-logs/ui/src/LogsPage.tsx; only manager operations
// belong in this catalogue.
export const auditLabels: Record<string, MessageKey> = {
	createUser: 'audit.action.createUser',
	updateUserProfile: 'audit.action.updateUserProfile',
	setUserRole: 'audit.action.setUserRole',
	setUserStatus: 'audit.action.setUserStatus',
	deleteUser: 'audit.action.deleteUser',
	issueUserLoginCode: 'audit.action.issueUserLoginCode',
	setUserSiteAccess: 'audit.action.setUserSiteAccess',
	revokeUserSessions: 'audit.action.revokeUserSessions',
	revokeUserSession: 'audit.action.revokeUserSession',
	revokeUserPasskey: 'audit.action.revokeUserPasskey',
	exchangeAuthCode: 'audit.action.exchangeAuthCode',
	verifyPasskeyLogin: 'audit.action.verifyPasskeyLogin',
	verifyPasskeyBinding: 'audit.action.verifyPasskeyBinding',
	verifyPasskeyEnrollment: 'audit.action.verifyPasskeyBinding',
	startPasskeyLogin: 'audit.action.startPasskeyLogin',
	startPasskeyBinding: 'audit.action.startPasskeyBinding',
	startPasskeyEnrollment: 'audit.action.startPasskeyBinding',
	logout: 'audit.action.logout',
	updateAccountProfile: 'audit.action.updateUserProfile',
	createSite: 'audit.action.createSite',
	provisionSite: 'audit.action.provisionSite',
	putSiteVisibility: 'audit.action.putSiteVisibility',
	updateSiteSettings: 'audit.action.updateSiteSettings',
	putSiteTheme: 'audit.action.putSiteTheme',
	createPost: 'audit.action.createPost',
	putPost: 'audit.action.putPost',
	putPostVocabulary: 'audit.action.putPostVocabulary',
	platformPutPostVocabulary: 'audit.action.putPostVocabulary',
	renamePostTag: 'audit.action.renamePostTag',
	platformRenamePostTag: 'audit.action.renamePostTag',
	putPostDirectory: 'audit.action.putPostDirectory',
	platformPutPostDirectory: 'audit.action.putPostDirectory',
	deletePostCategory: 'audit.action.deletePostCategory',
	platformDeletePostCategory: 'audit.action.deletePostCategory',
	deletePost: 'audit.action.deletePost',
	putFriends: 'audit.action.putFriends',
	putSocialLinks: 'audit.action.putSocialLinks',
	reapplySiteEdge: 'audit.action.reapplySiteEdge',
	putSiteConfig: 'audit.action.putSiteConfig',
	uploadAlbumPhoto: 'audit.action.uploadAlbumPhoto',
	processAlbums: 'audit.action.processAlbums',
	putAlbumYear: 'audit.action.putAlbumYear',
	deleteAlbumPhoto: 'audit.action.deleteAlbumPhoto',
	putFootprints: 'audit.action.putFootprints',
	createBuild: 'audit.action.createBuild',
	manageRadarService: 'audit.action.manageRadarService',
	uploadStaticPackage: 'delivery.upload',
	deploySelectedTheme: 'delivery.deployTheme',
	restoreOriginalWebsite: 'delivery.restoreOriginal',
	managePlatformUpdates: 'audit.action.managePlatformUpdates',
	getHostInfo: 'nav.server',
	getServerStorage: 'storage.title',
	removeServerStorage: 'storage.remove',
	getCaddyApps: 'nav.caddyApps',
	validateCaddyApp: 'caddy.validate',
	applyCaddyApp: 'apps.apply',
	attachCaddyEntrance: 'caddy.attachEntrance',
	probeCaddyEntrance: 'caddy.probe',
	platformTestAI: 'settings.testSaved',
	deleteBuildArtifacts: 'audit.action.deleteBuildArtifacts',
	deleteReleaseArtifacts: 'audit.action.deleteReleaseArtifacts',
	deleteBuildRecords: 'audit.action.deleteBuildRecords',
	deleteReleaseRecords: 'audit.action.deleteReleaseRecords',
	deleteTheme: 'audit.action.deleteTheme',
	installThemeSource: 'audit.action.installThemeSource',
	createPreviewLink: 'audit.action.createPreviewLink',
	closePreviewLink: 'audit.action.closePreviewLink',
	createRelease: 'audit.action.createRelease',
	rollbackRelease: 'audit.action.rollbackRelease'
};
export function operationText(operation: string): string {
	return auditLabels[operation] ? t(auditLabels[operation]) : operation;
}

export function changeValueText(field: string | undefined, value: string | undefined): string {
	if (value === undefined) return t('admin.never');
	if (field === 'siteRole' && value === '') return t('admin.noAccess');
	if (field === 'siteRole' && ['owner', 'editor', 'viewer'].includes(value))
		return t(`role.${value}` as MessageKey);
	if (field === 'platformRole' && ['admin', 'member'].includes(value))
		return t(`admin.role.${value}` as MessageKey);
	if (field === 'status' && ['pending', 'active', 'disabled', 'deleted'].includes(value))
		return t(`admin.status.${value}` as MessageKey);
	return value;
}

export function bytes(value?: number) {
	if (value == null) return t('host.unavailable');
	const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB'];
	let unit = 0;
	while (value >= 1024 && unit < units.length - 1) {
		value /= 1024;
		unit++;
	}
	return (
		value.toLocaleString(i18nSnapshot().locale, { maximumFractionDigits: 2 }) + ' ' + units[unit]
	);
}

export function contentCountItems(counts: ContentCounts): ContentStatisticItem[] {
	return (['posts', 'albums', 'photos', 'places', 'friends'] as const).map((key) => ({
		key,
		label: t(`content.count.${key}` as MessageKey),
		value: counts[key]
	}));
}
