// The grouped scroll region follows the robot-platform sidebar layout.
import { useLayoutEffect, useRef, type MouseEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { replayIcon } from '../icons/Icon';

export interface SidebarNavItem {
	to: string;
	label: string;
	icon?: ReactNode;
}

export interface SidebarNavGroup {
	key: string;
	label: string;
	items: SidebarNavItem[];
}

export type SidebarLinkClick = (event: MouseEvent<HTMLAnchorElement>, to: string) => void;

function NavigationGroup({ group, selected, compact, onClick }: {
	group: SidebarNavGroup;
	selected: string | null;
	compact: boolean;
	onClick: SidebarLinkClick;
}) {
	const list = useRef<HTMLUListElement>(null);
	const previous = useRef<string | null>(null);

	useLayoutEffect(() => {
		const node = list.current;
		const row = node?.querySelector<HTMLAnchorElement>('a[aria-current]')?.parentElement;
		const animate = previous.current !== null && selected !== previous.current;
		previous.current = selected;
		if (!node || !row) return;

		const position = (moving: boolean) => {
			node.toggleAttribute('data-slide', moving);
			node.style.setProperty('--sidebar-selection-top', `${row.offsetTop}px`);
			node.style.setProperty('--sidebar-selection-height', `${row.offsetHeight}px`);
		};
		position(animate);
		const scroller = node.closest('.sidebar-nav');
		if (scroller) {
			const bounds = scroller.getBoundingClientRect();
			const target = row.getBoundingClientRect();
			if (target.top < bounds.top) scroller.scrollTop += target.top - bounds.top;
			else if (target.bottom > bounds.bottom) scroller.scrollTop += target.bottom - bounds.bottom;
		}

		const observer = new ResizeObserver(() => {
			const top = `${row.offsetTop}px`;
			const height = `${row.offsetHeight}px`;
			if (top !== node.style.getPropertyValue('--sidebar-selection-top') ||
				height !== node.style.getPropertyValue('--sidebar-selection-height')) position(false);
		});
		observer.observe(node);
		observer.observe(row);
		return () => observer.disconnect();
	}, [compact, selected]);

	return (
		<div className="sidebar-group">
			<p className="sidebar-group-heading" aria-hidden="true">
				<span className="sidebar-group-text">{group.label}</span>
			</p>
			<ul ref={list} className="sidebar-nav-list" aria-label={group.label} data-selected={selected ? '' : undefined}>
				{group.items.map(({ to, label, icon }) => (
					<li key={to}>
						<Link
							className="sidebar-row"
							to={to}
							aria-current={selected === to ? 'page' : undefined}
							aria-label={compact ? label : undefined}
							title={compact ? label : undefined}
							onClick={(event) => {
								onClick(event, to);
								replayIcon(event.currentTarget);
							}}
						>
							<span className="sidebar-icon">{icon}</span>
							<span className="sidebar-row-label">{label}</span>
						</Link>
					</li>
				))}
			</ul>
		</div>
	);
}

export default function SidebarNav({ groups, selected, compact, label, onClick }: {
	groups: SidebarNavGroup[];
	selected: string | null;
	compact: boolean;
	label: string;
	onClick: SidebarLinkClick;
}) {
	return (
		<nav className="sidebar-nav" aria-label={label}>
			{groups.map((group) => (
				<NavigationGroup
					key={group.key}
					group={group}
					selected={group.items.some(({ to }) => to === selected) ? selected : null}
					compact={compact}
					onClick={onClick}
				/>
			))}
		</nav>
	);
}
