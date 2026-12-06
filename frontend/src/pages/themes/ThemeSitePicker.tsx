import { useSyncExternalStore } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Empty, Modal } from 'antd';
import { useAnchoredModalMotion, type ModalMotionOrigin } from '../../components/useAnchoredModalMotion';
import { RetryButton } from '../../components/ActionButton';
import PageLoading from '../../components/PageLoading';
import { canEditSite, type Theme } from '../../lib/api/management';
import { t } from '../../lib/i18n/index';
import { loadSiteList, siteListSnapshot, subscribeSiteList } from '../../lib/sites/site-list';

const sharedThemeParts = [
	['.theme-catalog-name > span:first-child', '.theme-picker-name'],
	['.theme-catalog-version', '.theme-picker-version']
] as const;
const fadingThemeParts = '.ant-modal-header, .ant-modal-close, .theme-site-list, .ant-alert, .ant-empty';

export default function ThemeSitePicker({ theme, open, origin, onClose, onClosed }: {
	theme: Theme | undefined;
	open: boolean;
	origin?: ModalMotionOrigin;
	onClose: () => void;
	onClosed: () => void;
}) {
	const snapshot = useSyncExternalStore(subscribeSiteList, siteListSnapshot);
	const sites = snapshot.sites.filter((site) => site.workspace?.themeSelectable && canEditSite(site));
	const motion = useAnchoredModalMotion(open, theme ? origin : undefined, sharedThemeParts, fadingThemeParts);
	const search = theme ? new URLSearchParams({ tab: 'theme', candidate: theme.id, version: theme.version }) : null;
	return (
		<Modal {...motion} afterClose={onClosed} title={t('themes.chooseSite')} footer={null} onCancel={onClose}>
			{theme && <p><span className="theme-picker-name">{theme.name || theme.themeId}</span>{' '}
				<code className="theme-picker-version">{theme.version}</code></p>}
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
