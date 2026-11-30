// Layout and temporary hover expansion follow the robot-platform sidebar.
import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { Tooltip } from 'antd';
import { t } from '../../lib/i18n';
import Icon from '../icons/Icon';
import SidebarNav, { type SidebarNavGroup } from './SidebarNav';
import SidebarActions, { type SidebarAction } from './SidebarActions';
import SidebarFoot from './SidebarFoot';
import SidebarLink from './SidebarLink';
import type { SidebarMode } from './sidebarMode';

const narrowViewport = '(max-width: 991px)';

export default function Sidebar({ id, mode, hoverExpand, modeButton, location, actions, menuGroups, selected }: {
	id: string;
	mode: SidebarMode;
	hoverExpand: boolean;
	modeButton: ReactNode;
	location?: string;
	actions: SidebarAction[];
	menuGroups: SidebarNavGroup[];
	selected: string | null;
}) {
	const [hovering, setHovering] = useState(false);
	const peeking = mode === 'icons' && hoverExpand && hovering;
	const compact = mode === 'icons' && !peeking;

	useLayoutEffect(() => setHovering(false), [mode, hoverExpand]);
	useEffect(() => {
		if (!peeking) return;
		const narrow = window.matchMedia(narrowViewport);
		const dismiss = (event: KeyboardEvent) => {
			if (event.key === 'Escape' && !event.defaultPrevented) setHovering(false);
		};
		const onNarrow = (event: MediaQueryListEvent) => {
			if (event.matches) setHovering(false);
		};
		window.addEventListener('keydown', dismiss);
		narrow.addEventListener('change', onNarrow);
		return () => {
			window.removeEventListener('keydown', dismiss);
			narrow.removeEventListener('change', onNarrow);
		};
	}, [peeking]);

	return (
		<aside
			className="app-sider"
			data-mode={mode}
			data-peeking={peeking ? '' : undefined}
			data-compact={compact ? '' : undefined}
			onPointerEnter={(event) => {
				if (compact && hoverExpand && event.pointerType === 'mouse' && !window.matchMedia(narrowViewport).matches) {
					setHovering(true);
				}
			}}
			onPointerLeave={(event) => {
				if (event.pointerType === 'mouse') setHovering(false);
			}}
		>
			<div id={id} className="sidebar-panel">
				<div className="sidebar-content">
					<div className="sidebar-brand">
						<SidebarLink to="/sites" tooltip={compact ? t('app.title') : undefined} aria-label={t('app.title')}>
							<img src="/favicon.svg" alt="" width={24} height={24} />
							<span className="sidebar-row-label">{t('app.title')}</span>
						</SidebarLink>
						{modeButton}
					</div>
					{location && (
						<Tooltip title={compact ? location : null} placement="right">
							<h2 className="sidebar-row sidebar-location" title={compact ? undefined : location}>
								<span className="sidebar-icon"><Icon name="globe" size={20} /></span>
								<span className="sidebar-row-label">{location}</span>
							</h2>
						</Tooltip>
					)}
					<SidebarActions items={actions} ariaLabel={t('nav.actions')} compact={compact} />
					<SidebarNav groups={menuGroups} selected={selected} compact={compact} label={t('app.title')} />
					<SidebarFoot compact={compact} />
				</div>
			</div>
		</aside>
	);
}
