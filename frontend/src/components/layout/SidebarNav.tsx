// The grouped scroll region follows the robot-platform sidebar layout.
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import SidebarLink from './SidebarLink';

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

function NavigationGroup({ group, selected, compact }: {
	group: SidebarNavGroup;
	selected: string | null;
	compact: boolean;
}) {
	const list = useRef<HTMLUListElement>(null);
	const previous = useRef<string | null>(null);
	const headingLines = compact && /^(\p{Script=Han}{2,3}?)(\p{Script=Han}{2,3})$/u.exec(group.label);

	useLayoutEffect(() => {
		const node = list.current;
		const row = node?.querySelector<HTMLAnchorElement>('a[aria-current]')?.parentElement;
		const animate = previous.current !== null && selected !== previous.current;
		previous.current = selected;
		if (!node || !row) return;

		let top = row.offsetTop;
		let height = row.offsetHeight;
		let width = node.offsetWidth;
		const position = (moving: boolean) => {
			node.toggleAttribute('data-slide', moving);
			node.style.setProperty('--sidebar-selection-top', `${top}px`);
			node.style.setProperty('--sidebar-selection-height', `${height}px`);
		};
		const scroller = node.closest('.sidebar-nav');
		let scrollDelta = 0;
		if (scroller) {
			const bounds = scroller.getBoundingClientRect();
			const target = row.getBoundingClientRect();
			if (target.top < bounds.top) scrollDelta = target.top - bounds.top;
			else if (target.bottom > bounds.bottom) scrollDelta = target.bottom - bounds.bottom;
			if (scrollDelta) scroller.scrollTop += scrollDelta;
		}
		position(animate && scrollDelta === 0);
		const onScroll = () => node.removeAttribute('data-slide');
		scroller?.addEventListener('scroll', onScroll, { passive: true });

		const observer = new ResizeObserver(() => {
			const nextTop = row.offsetTop;
			const nextHeight = row.offsetHeight;
			const nextWidth = node.offsetWidth;
			if (top === nextTop && height === nextHeight && width === nextWidth) return;
			top = nextTop;
			height = nextHeight;
			width = nextWidth;
			position(false);
		});
		observer.observe(node);
		observer.observe(row);
		return () => {
			observer.disconnect();
			scroller?.removeEventListener('scroll', onScroll);
		};
	}, [compact, selected]);

	return (
		<div className="sidebar-group">
			<p className="sidebar-group-heading" aria-hidden="true">
				<span className="sidebar-group-text">
					{headingLines ? (
						<>
							<span className="sidebar-group-line">{headingLines[1]}</span>
							<span className="sidebar-group-line">{headingLines[2]}</span>
						</>
					) : group.label}
				</span>
			</p>
			<ul ref={list} className="sidebar-nav-list" aria-label={group.label} data-selected={selected ? '' : undefined}>
				{group.items.map(({ to, label, icon }) => (
					<li key={to}>
						<SidebarLink
							className="sidebar-row"
							to={to}
							aria-current={selected === to ? 'page' : undefined}
							tooltip={compact ? label : undefined}
						>
							<span className="sidebar-icon">{icon}</span>
							<span className="sidebar-row-label">{label}</span>
						</SidebarLink>
					</li>
				))}
			</ul>
		</div>
	);
}

export default function SidebarNav({ groups, selected, compact, label }: {
	groups: SidebarNavGroup[];
	selected: string | null;
	compact: boolean;
	label: string;
}) {
	return (
		<nav className="sidebar-nav" aria-label={label}>
			{groups.map((group) => (
				<NavigationGroup
					key={group.key}
					group={group}
					selected={group.items.some(({ to }) => to === selected) ? selected : null}
					compact={compact}
				/>
			))}
		</nav>
	);
}
