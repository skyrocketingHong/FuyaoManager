import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { replayIcon } from '../icons/Icon';
import type { SidebarLinkClick } from './SidebarNav';

export interface SidebarAction {
	key: string;
	to: string;
	label: string;
	icon?: ReactNode;
	trailing?: ReactNode;
	active?: boolean;
}

export default function SidebarActions({ items, ariaLabel, compact, onClick }: {
	items: SidebarAction[];
	ariaLabel: string;
	compact: boolean;
	onClick: SidebarLinkClick;
}) {
	return (
		<div className="sidebar-actions" role="group" aria-label={ariaLabel}>
			{items.map(({ key, to, label, icon, trailing, active }) => (
				<Link
					key={key}
					className="sidebar-row"
					to={to}
					aria-current={active ? 'page' : undefined}
					aria-label={compact ? label : undefined}
					title={compact ? label : undefined}
					onClick={(event) => {
						onClick(event, to);
						replayIcon(event.currentTarget);
					}}
				>
					<span className="sidebar-icon">{icon}</span>
					<span className="sidebar-row-label">{label}</span>
					{trailing && <span className="sidebar-action-trailing">{trailing}</span>}
				</Link>
			))}
		</div>
	);
}
