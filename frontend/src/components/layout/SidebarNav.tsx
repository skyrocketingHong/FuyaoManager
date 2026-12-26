// The grouped scroll region follows the robot-platform sidebar layout.
import { ProgressiveBlur } from 'manager-ui/cards';
import { observeScrollEdges } from 'manager-ui/motion/scrollFade';
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { animateSelection, type SelectionInput } from '../../lib/ui/selectionMotion';
import { useReducedMotion } from '../../lib/ui/useReducedMotion';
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

function NavigationGroup({
	group,
	selected,
	compact
}: {
	group: SidebarNavGroup;
	selected: string | null;
	compact: boolean;
}) {
	const headingLines =
		compact && /^(\p{Script=Han}{2,3}?)(\p{Script=Han}{2,3})$/u.exec(group.label);

	return (
		<div className="sidebar-group">
			<p className="sidebar-group-heading" aria-hidden="true">
				<span className="sidebar-group-text">
					{headingLines ? (
						<>
							<span className="sidebar-group-line">{headingLines[1]}</span>
							<span className="sidebar-group-line">{headingLines[2]}</span>
						</>
					) : (
						group.label
					)}
				</span>
			</p>
			<ul className="sidebar-nav-list" aria-label={group.label}>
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

export default function SidebarNav({
	groups,
	selected,
	compact,
	label
}: {
	groups: SidebarNavGroup[];
	selected: string | null;
	compact: boolean;
	label: string;
}) {
	const nav = useRef<HTMLElement>(null);
	const indicator = useRef<HTMLSpanElement>(null);
	const moving = useRef<Animation>(undefined);
	const previous = useRef<{ row: HTMLElement; compact: boolean }>(undefined);
	const input = useRef<SelectionInput>(undefined);
	const reducedMotion = useReducedMotion();

	useEffect(() => {
		if (nav.current) return observeScrollEdges(nav.current);
	}, []);
	useLayoutEffect(() => () => moving.current?.cancel(), []);
	useLayoutEffect(() => {
		const scroller = nav.current;
		const marker = indicator.current;
		if (!scroller || !marker) return;
		const row = scroller.querySelector<HTMLElement>('.sidebar-row[aria-current="page"]');
		const before = previous.current;
		const modality =
			input.current ?? (window.matchMedia('(pointer: coarse)').matches ? 'touch' : 'mouse');
		input.current = undefined;
		previous.current = row ? { row, compact } : undefined;
		if (!row) {
			moving.current?.cancel();
			return;
		}

		const from = marker.getBoundingClientRect();
		moving.current?.cancel();
		moving.current = undefined;
		let top = row.offsetTop;
		const bounds = scroller.getBoundingClientRect();
		const target = row.getBoundingClientRect();
		const scrollDelta =
			target.top < bounds.top
				? target.top - bounds.top
				: target.bottom > bounds.bottom
					? target.bottom - bounds.bottom
					: 0;
		if (scrollDelta) scroller.scrollTop += scrollDelta;
		marker.style.setProperty('--sidebar-selection-top', `${top}px`);
		const to = marker.getBoundingClientRect();
		if (
			before &&
			before.row !== row &&
			before.row.isConnected &&
			before.compact === compact &&
			before.row.closest('.sidebar-group') === row.closest('.sidebar-group') &&
			!scrollDelta &&
			from.width &&
			from.height &&
			to.width &&
			to.height &&
			typeof marker.animate === 'function'
		) {
			moving.current = animateSelection(marker, from, to, modality, reducedMotion, 'vertical');
		}

		let width = scroller.clientWidth;
		let height = scroller.clientHeight;
		const observer = new ResizeObserver(() => {
			const next = row.offsetTop;
			if (next === top && width === scroller.clientWidth && height === scroller.clientHeight)
				return;
			top = next;
			width = scroller.clientWidth;
			height = scroller.clientHeight;
			moving.current?.cancel();
			moving.current = undefined;
			marker.style.setProperty('--sidebar-selection-top', `${top}px`);
		});
		observer.observe(scroller);
		observer.observe(row);
		return () => observer.disconnect();
	}, [compact, selected, reducedMotion]);

	return (
		<div className="sidebar-scroll">
			<nav
				ref={nav}
				className="sidebar-nav"
				aria-label={label}
				onClickCapture={(event) => {
					if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
					const pointer = (event.nativeEvent as PointerEvent).pointerType;
					input.current =
						event.detail === 0
							? 'keyboard'
							: pointer === 'touch' || pointer === 'pen'
								? 'touch'
								: 'mouse';
				}}
			>
				<span
					ref={indicator}
					className="sidebar-selection"
					aria-hidden="true"
					hidden={!groups.some(({ items }) => items.some(({ to }) => to === selected))}
				/>
				{groups.map((group) => (
					<NavigationGroup
						key={group.key}
						group={group}
						selected={group.items.some(({ to }) => to === selected) ? selected : null}
						compact={compact}
					/>
				))}
			</nav>
			<ProgressiveBlur className="scroll-edge-blur" edge="top" />
			<ProgressiveBlur className="scroll-edge-blur" edge="bottom" />
		</div>
	);
}
