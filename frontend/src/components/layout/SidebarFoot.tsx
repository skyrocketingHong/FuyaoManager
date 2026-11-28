import { siGithub } from 'simple-icons';
import { t } from '../../lib/i18n';
import AccountMenu from './AccountMenu';

export default function SidebarFoot({ compact, accountEnabled }: { compact: boolean; accountEnabled: boolean }) {
	return (
		<footer className="sidebar-foot">
			<AccountMenu sidebar compact={compact} enabled={accountEnabled} />
			<a
				className="sidebar-row sidebar-project"
				href="https://github.com/skyrocketingHong/FuyaoManager"
				target="_blank"
				rel="noreferrer"
				aria-label={t('app.projectRepository')}
				title={compact ? t('app.projectRepository') : undefined}
			>
				<span className="sidebar-icon">
					<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
						<path d={siGithub.path} />
					</svg>
				</span>
				<span className="sidebar-row-label">Fuyao Manager</span>
			</a>
		</footer>
	);
}
