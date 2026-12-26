import { useSyncExternalStore } from 'react';
import { sessionSnapshot, subscribeSession } from '../../lib/session';
import { siGithub } from 'simple-icons';
import { Tooltip } from 'antd';
import { t } from '../../lib/i18n/index';
import AccountMenu from './AccountMenu';
import PlatformVersion from './PlatformVersion';

export default function SidebarFoot({ compact }: { compact: boolean }) {
	const admin = useSyncExternalStore(subscribeSession, sessionSnapshot).user?.platformRole === 'admin';
	const repository = t('app.projectRepository');
	return (
		<footer className="sidebar-foot">
			<Tooltip title={compact ? repository : null} placement="right" trigger={['hover', 'focus']}>
				<a
					className="sidebar-row sidebar-project"
					href="https://github.com/skyrocketingHong/FuyaoManager"
					target="_blank"
					rel="noreferrer"
					aria-label={repository}
				>
					<span className="sidebar-icon">
						<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
							<path d={siGithub.path} />
						</svg>
					</span>
					<span className="sidebar-row-label">Fuyao Manager</span>
				</a>
			</Tooltip>
			<AccountMenu compact={compact} />
			<PlatformVersion compact={compact} admin={admin} />
		</footer>
	);
}
