import { useSyncExternalStore } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Empty, Modal } from 'antd';
import { RetryButton } from '../../components/ActionButton';
import PageLoading from '../../components/PageLoading';
import { canEditSite, type Theme } from '../../lib/api/management';
import { t } from '../../lib/i18n/index';
import { loadSiteList, siteListSnapshot, subscribeSiteList } from '../../lib/sites/site-list';

export default function ThemeSitePicker({ theme, onClose }: { theme: Theme | undefined; onClose: () => void }) {
	const snapshot = useSyncExternalStore(subscribeSiteList, siteListSnapshot);
	const sites = snapshot.sites.filter((site) => site.workspace?.themeSelectable && canEditSite(site));
	const search = theme ? new URLSearchParams({ tab: 'theme', candidate: theme.id, version: theme.version }) : null;
	return (
		<Modal open={!!theme} title={t('themes.chooseSite')} footer={null} onCancel={onClose}>
			{theme && <p>{theme.name || theme.themeId} <code>{theme.version}</code></p>}
			{!theme ? null : snapshot.status === 'error' ? (
				<Alert type="error" showIcon title={t('error.generic')} action={<RetryButton onClick={() => void loadSiteList(true)} />} />
			) : snapshot.status !== 'ready' ? (
				<PageLoading />
			) : sites.length === 0 ? (
				<Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('themes.noSelectableSites')} />
			) : (
				<ul className="theme-site-list">
					{sites.map((site) => (
						<li key={site.siteId}>
							<Link to={`/sites/${encodeURIComponent(site.siteId)}/releases?${search}`}>{site.name}</Link>
						</li>
					))}
				</ul>
			)}
		</Modal>
	);
}
