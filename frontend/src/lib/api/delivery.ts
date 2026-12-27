import { ApiError, api } from './client';
import type { BuildTask } from './management';
import type { ContentTargetGuard } from './content-workflow';
import { t } from '../i18n/index';

export function artifactLabel(artifact: Pick<BuildTask, 'artifactKind' | 'theme'>): string {
	return artifact.theme
		? `${artifact.theme.themeId} @ ${artifact.theme.version}`
		: t('delivery.staticPackage');
}

export function deploymentPending(build: Pick<BuildTask, 'deploymentStatus'>): boolean {
	return build.deploymentStatus === 'waiting' || build.deploymentStatus === 'publishing';
}

export async function uploadStaticPackage(siteId: string, file: File, spaFallback = false) {
	const body = new FormData();
	body.set('file', file);
	if (spaFallback) body.set('spaFallback', 'true');
	const { data } = await api<BuildTask>('POST', `/api/v1/sites/${siteId}/static-packages`, {
		body,
		multipart: true
	});
	return data;
}

export interface ThemeDeploymentSelection {
	themeId: string;
	themeVersion: string;
	themeSelectionRevision: number;
}

export function newRequestId() {
	const bytes = crypto.getRandomValues(new Uint8Array(16));
	bytes[6] = (bytes[6] & 15) | 64;
	bytes[8] = (bytes[8] & 63) | 128;
	const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
	return [
		hex.slice(0, 8),
		hex.slice(8, 12),
		hex.slice(12, 16),
		hex.slice(16, 20),
		hex.slice(20)
	].join('-');
}

export async function deployTheme(
	siteId: string,
	selection: ThemeDeploymentSelection,
	contentTarget?: ContentTargetGuard
) {
	const intent = { ...selection, ...(contentTarget ? { contentTarget } : {}) };
	const fingerprint = JSON.stringify(intent);
	const key = `fuyao-theme-deployment:${siteId}`;
	let requestId = newRequestId();
	try {
		const saved = JSON.parse(sessionStorage.getItem(key) ?? 'null') as {
			fingerprint?: string;
			requestId?: string;
		} | null;
		if (saved?.fingerprint === fingerprint && saved.requestId) requestId = saved.requestId;
		sessionStorage.setItem(key, JSON.stringify({ fingerprint, requestId }));
	} catch {
		/* Session persistence is optional in private browsers. */
	}
	const clearReceipt = () => {
		try {
			const saved = JSON.parse(sessionStorage.getItem(key) ?? 'null');
			if (saved?.requestId === requestId) sessionStorage.removeItem(key);
		} catch {
			/* Storage may be disabled. */
		}
	};
	try {
		const { data } = await api<BuildTask>('POST', `/api/v1/sites/${siteId}/releases/from-theme`, {
			body: { ...intent, requestId }
		});
		clearReceipt();
		return data;
	} catch (error) {
		if (error instanceof ApiError && error.status >= 400 && error.status < 500) clearReceipt();
		throw error;
	}
}

export async function restoreOriginalWebsite(siteId: string, expectedReleaseId: string) {
	await api('POST', `/api/v1/sites/${siteId}/releases/restore-original`, {
		body: { expectedReleaseId }
	});
}
