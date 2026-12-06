import { useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Empty } from 'antd';
import AnchoredDrawer from '../../components/AnchoredDrawer';
import type { DrawerMotionOrigin } from '../../components/useAnchoredDrawerMotion';
import { RetryButton } from '../../components/ActionButton';
import PageLoading from '../../components/PageLoading';
import VersionText from '../../components/VersionText';
import { useAdminQuery } from '../../lib/admin/requests';
import { getThemeVersionUsage, type Theme, type ThemeVersionReference } from '../../lib/api/management';
import { t, type MessageKey } from '../../lib/i18n/index';

const statusKeys: Partial<Record<string, MessageKey>> = {
	queued: 'builds.status.queued',
	running: 'builds.status.running',
	succeeded: 'builds.status.succeeded',
	failed: 'builds.status.failed',
	publishing: 'delivery.publishing',
	live: 'releases.status.live',
	superseded: 'releases.status.superseded'
};

const referenceLabels: Record<ThemeVersionReference['kind'], MessageKey> = {
	site_selection: 'themes.usageSiteSelection',
	build: 'themes.usageBuild',
	release: 'themes.usageRelease',
	media_task: 'themes.usageMediaTask',
	shared_package: 'themes.usageSharedPackage'
};

function deploymentLink(path: string, reference: ThemeVersionReference) {
	switch (reference.kind) {
		case 'site_selection':
			return `${path}/releases?tab=theme`;
		case 'build':
			return `${path}/releases?${new URLSearchParams({ tab: 'builds', buildId: reference.id ?? '' })}`;
		case 'release':
			return `${path}/releases?${new URLSearchParams({ tab: 'releases', releaseId: reference.id ?? '' })}`;
		case 'media_task':
			return `${path}/albums`;
	}
}

function ReferenceIdentity({ reference }: { reference: ThemeVersionReference }) {
	if (reference.canOpen === false) return t('themes.usagePrivateSite');
	if (reference.kind === 'shared_package') {
		return <>{reference.themeId} <VersionText>{reference.version}</VersionText></>;
	}
	const site = reference.siteName || reference.siteId;
	const sitePath = reference.siteId && reference.canOpen ? `/sites/${encodeURIComponent(reference.siteId)}` : undefined;
	const link = sitePath ? deploymentLink(sitePath, reference)
		: reference.kind === 'media_task' && !reference.siteId ? '/content/albums' : undefined;
	const identity = reference.kind === 'site_selection' ? site : (
		<>{site ?? t('nav.albums')} <VersionText>{reference.id}</VersionText></>
	);
	return link && identity ? <Link to={link}>{identity}</Link> : identity;
}

export function ThemeVersionReferences({ references }: { references: ThemeVersionReference[] }) {
	const mayCleanHistory = references.some(({ kind, status }) =>
		(kind === 'build' && (status === 'succeeded' || status === 'failed')) ||
		(kind === 'release' && (status === 'superseded' || status === 'failed'))
	);
	return (
		<>
			<ul className="theme-removal-list theme-usage-list">
				{references.map((reference, index) => {
					const key = `${reference.kind}:${reference.id ?? index}`;
					const label = referenceLabels[reference.kind];
					if (!label) return <li key={key}>{t('themes.usageUnrecognized')}</li>;
					const statusKey = reference.status && statusKeys[reference.status];
					return (
						<li key={key}>
							<span>{t(label)}</span>
							<div><ReferenceIdentity reference={reference} /></div>
							{reference.status && <div>{statusKey ? t(statusKey) : reference.status}</div>}
							{(reference.artifactState === 'deleted' || reference.artifactState === 'deleting') && (
								<div>{t(`artifacts.${reference.artifactState}`)}</div>
							)}
						</li>
					);
				})}
			</ul>
			{mayCleanHistory && <p className="theme-usage-hint">{t('themes.usageHistoryCleanup')}</p>}
		</>
	);
}

function ThemeVersionUsageList({ id, active }: { id: string; active: boolean }) {
	const load = useCallback((signal: AbortSignal) => getThemeVersionUsage(id, signal), [id]);
	const query = useAdminQuery(load, { enabled: active });
	if (query.error) {
		return <Alert type="error" showIcon title={t('themes.usageReadFailed')}
			action={<RetryButton onClick={query.reload} />} />;
	}
	if (!query.data) return <PageLoading spec="section" />;
	if (query.data.length === 0) {
		return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('themes.usageEmpty')} />;
	}
	return <ThemeVersionReferences references={query.data} />;
}

type UsageTheme = Pick<Theme, 'id' | 'themeId' | 'name' | 'version'>;

export default function ThemeVersionUsage({
	theme, origin, open, onClose, onClosed
}: {
	theme?: UsageTheme;
	origin?: DrawerMotionOrigin;
	open: boolean;
	onClose: () => void;
	onClosed: () => void;
}) {
	const title = theme && t('themes.usageTitle', { name: theme.name ?? theme.themeId, version: theme.version });
	return (
		<AnchoredDrawer title={title} open={open && !!theme} origin={theme ? origin : undefined}
			onClose={onClose} afterOpenChange={(visible) => { if (!visible) onClosed(); }}
			closable={{ 'aria-label': t('workflow.close') }}>
			{theme && <ThemeVersionUsageList key={theme.id} id={theme.id} active={open} />}
		</AnchoredDrawer>
	);
}
