import type { ReactNode } from 'react';
import SidebarLink from './SidebarLink';

export interface SidebarAction {
	key: string;
	to: string;
	label: string;
	icon?: ReactNode;
	trailing?: ReactNode;
	active?: boolean;
	viewTransition?: boolean;
}

export default function SidebarActions({ items, ariaLabel, compact }: {
	items: SidebarAction[];
	ariaLabel: string;
	compact: boolean;
}) {
	return (
		<div className="sidebar-actions" role="group" aria-label={ariaLabel}>
			{items.map(({ key, to, label, icon, trailing, active, viewTransition }) => (
				<SidebarLink
					key={key}
					className="sidebar-row"
					to={to}
					viewTransition={viewTransition}
					aria-current={active ? 'page' : undefined}
					tooltip={compact ? label : undefined}
				>
					<span className="sidebar-icon">{icon}</span>
					<span className="sidebar-row-label">{label}</span>
					{trailing && <span className="sidebar-action-trailing">{trailing}</span>}
				</SidebarLink>
			))}
		</div>
	);
}
