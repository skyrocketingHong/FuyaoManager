// Desktop and drawer share the same sidebar regions and navigation.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { t } from '../../lib/i18n';
import SidebarNav, { type SidebarLinkClick, type SidebarNavGroup } from './SidebarNav';
import SidebarActions, { type SidebarAction } from './SidebarActions';
import SidebarFoot from './SidebarFoot';

export interface SidebarContentProps {
	location?: string;
	actions: SidebarAction[];
	menuGroups: SidebarNavGroup[];
	selected: string | null;
	onNavigationClick: SidebarLinkClick;
	modeButton?: ReactNode;
	compact?: boolean;
	accountEnabled?: boolean;
}

export default function SidebarContent({
	location,
	actions,
	menuGroups,
	selected,
	onNavigationClick,
	modeButton,
	compact = false,
	accountEnabled = true
}: SidebarContentProps) {
	return (
		<div className="sidebar-content">
			<div className="sidebar-brand">
				<Link to="/sites" onClick={(event) => onNavigationClick(event, '/sites')}>
					<img src="/favicon.svg" alt="" width={24} height={24} />
					<span>{t('app.title')}</span>
				</Link>
				{modeButton}
			</div>
			{location && (
				<h2 className="sidebar-location" title={location}>
					{location}
				</h2>
			)}
			<SidebarActions items={actions} ariaLabel={t('nav.actions')} compact={compact} onClick={onNavigationClick} />
			<SidebarNav groups={menuGroups} selected={selected} compact={compact} label={t('app.title')} onClick={onNavigationClick} />
			<SidebarFoot compact={compact} accountEnabled={accountEnabled} />
		</div>
	);
}
