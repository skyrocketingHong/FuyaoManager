import { Button, Dropdown, theme, type ButtonProps, type DropdownProps } from 'antd';
import type { MenuRef } from 'antd/es/menu';
import {
	cloneElement, isValidElement, useCallback, useLayoutEffect, useRef, useState,
	type CSSProperties, type ReactNode, type Ref
} from 'react';
import { surfaceDuration, surfaceEasing, surfaceFrame, type SurfaceInput } from '../lib/ui/anchorMotion';
import type { PillBounds } from '../lib/ui/pillMotion';
import './anchored-menu.css';

type Props = Pick<DropdownProps, 'disabled' | 'menu' | 'onOpenChange' | 'open' | 'placement'> & {
	button: ButtonProps;
	children?: ReactNode;
};

function foldAtTrigger(trigger: DOMRect, menu: DOMRect): PillBounds {
	const height = Math.min(trigger.height, 8);
	const width = Math.min(trigger.width, menu.width);
	const above = menu.bottom <= trigger.top + trigger.height / 2;
	const rightAligned = Math.abs(menu.right - trigger.right) < Math.abs(menu.left - trigger.left);
	return {
		left: rightAligned ? trigger.right - width : trigger.left,
		top: above ? trigger.top - height : trigger.bottom,
		width,
		height
	};
}

function menuRows(list: HTMLUListElement) {
	return Array.from(list.children).filter((row): row is HTMLElement =>
		row instanceof HTMLElement && !row.matches('[aria-hidden="true"], [role="separator"]'));
}

export default function AnchoredMenu({
	button, children, disabled, menu, onOpenChange, open: controlled, placement
}: Props) {
	const [uncontrolled, setUncontrolled] = useState(false);
	const open = controlled ?? uncontrolled;
	const { token } = theme.useToken();
	const trigger = useRef<HTMLButtonElement>(null);
	const list = useRef<HTMLUListElement | null>(null);
	const lastInput = useRef<SurfaceInput>('keyboard');
	const ongoing = useRef<Animation | undefined>(undefined);
	const fadingRows = useRef<Animation[]>([]);
	const interruptedBounds = useRef<PillBounds | undefined>(undefined);
	const priorOpen = useRef(false);

	const setMenuRef = useCallback((ref: MenuRef | null) => {
		list.current = ref?.menu?.list ?? null;
	}, []);

	function changeOpen(next: boolean, info: Parameters<NonNullable<DropdownProps['onOpenChange']>>[1]) {
		const current = list.current;
		if (next && ongoing.current && current?.isConnected) {
			interruptedBounds.current = current.getBoundingClientRect();
		}
		if (controlled === undefined) setUncontrolled(next);
		onOpenChange?.(next, info);
		if (!next && (info.source === 'menu' || lastInput.current === 'keyboard')) {
			queueMicrotask(() => {
				const active = document.activeElement;
				if (active === document.body || active && current?.contains(active)) {
					trigger.current?.focus({ preventScroll: true });
				}
			});
		}
	}

	useLayoutEffect(() => {
		if (open === priorOpen.current) return;
		priorOpen.current = open;
		const input = lastInput.current;
		const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
		let frame = 0;
		let attempts = 0;

		function run() {
			const node = list.current;
			const anchor = trigger.current;
			const popup = node?.closest<HTMLElement>('.ant-dropdown');
			if (open && (!popup || popup.getBoundingClientRect().right < 0) && attempts++ < 6) {
				frame = requestAnimationFrame(run);
				return;
			}
			if (!node || !popup || !anchor || typeof node.animate !== 'function') return;

			const reduced = preference.matches;
			const frameDuration = reduced ? 150 : surfaceDuration(input);
			popup.toggleAttribute('data-menu-exiting', !open);
			node.toggleAttribute('inert', !open);
			const presented = interruptedBounds.current ?? (ongoing.current ? node.getBoundingClientRect() : undefined);
			interruptedBounds.current = undefined;
			const rows = menuRows(node);
			const rowOpacities = fadingRows.current.length ? rows.map((row) => getComputedStyle(row).opacity) : [];
			const startingOpacity = ongoing.current ? getComputedStyle(node).opacity : undefined;

			ongoing.current?.cancel();
			fadingRows.current.forEach((animation) => animation.cancel());
			fadingRows.current = [];
			const layout = node.getBoundingClientRect();
			const source = anchor.getBoundingClientRect();
			if (!layout.width || !layout.height || !source.width || !source.height) {
				popup.removeAttribute('data-menu-exiting');
				return;
			}

			const folded = foldAtTrigger(source, layout);
			const keyframes = reduced
				? [{ opacity: startingOpacity ?? (open ? 0 : 1) }, { opacity: open ? 1 : 0 }]
				: [
					surfaceFrame(presented?.width && presented.height ? presented : open ? folded : layout, layout),
					surfaceFrame(open ? layout : folded, layout)
				];
			const motion = node.animate(keyframes, {
				duration: frameDuration,
				easing: reduced ? 'ease-out' : surfaceEasing,
				fill: 'both'
			});
			ongoing.current = motion;
			if (!reduced) {
				fadingRows.current = rows.map((row, index) => {
					const delay = open ? Math.min(frameDuration - 35, frameDuration / 2 + index * 25) : 0;
					const fade = row.animate([
						{ opacity: rowOpacities[index] ?? (open ? 0 : 1) },
						{ opacity: open ? 1 : 0 }
					], {
						delay,
						duration: open ? Math.max(35, frameDuration - delay) : frameDuration * 0.3,
						easing: 'ease-out',
						fill: 'both'
					});
					void fade.finished.catch(() => {});
					return fade;
				});
			}

			const settle = () => {
				if (ongoing.current !== motion) return;
				ongoing.current = undefined;
				popup.removeAttribute('data-menu-exiting');
				motion.cancel();
				fadingRows.current.forEach((animation) => animation.cancel());
				fadingRows.current = [];
			};
			void motion.finished.then(settle, settle);
		}

		// Stop animating during a viewport resize. Ant Design continues to align the portal.
		const settleOnResize = () => ongoing.current?.finish();
		const settleOnPreference = () => {
			if (preference.matches) settleOnResize();
		};
		window.addEventListener('resize', settleOnResize);
		preference.addEventListener('change', settleOnPreference);
		run();
		return () => {
			cancelAnimationFrame(frame);
			window.removeEventListener('resize', settleOnResize);
			preference.removeEventListener('change', settleOnPreference);
		};
	}, [open]);

	useLayoutEffect(() => () => {
		ongoing.current?.cancel();
		fadingRows.current.forEach((animation) => animation.cancel());
	}, []);

	useLayoutEffect(() => {
		if (!open) return;
		let frame = 0;
		let attempts = 0;
		let cleanup = () => {};
		function bind() {
			const node = list.current;
			if (!node || !node.isConnected) {
				if (attempts++ < 6) frame = requestAnimationFrame(bind);
				return;
			}

			let highlighted: HTMLElement | undefined;
			const clear = () => {
				highlighted = undefined;
				node.removeAttribute('data-menu-highlight');
			};
			const highlight = (event: Event) => {
				const row = event.target instanceof HTMLElement
					? event.target.closest<HTMLElement>('[role="menuitem"]')
					: null;
				if (!row || row.getAttribute('aria-disabled') === 'true' || !node.contains(row)) {
					clear();
					return;
				}
				if (row === highlighted) return;
				const bounds = node.getBoundingClientRect();
				const scale = bounds.height / node.offsetHeight;
				if (!scale) return;
				const item = row.getBoundingClientRect();
				node.style.setProperty('--anchored-menu-highlight-y', `${(item.top - bounds.top) / scale}px`);
				node.style.setProperty('--anchored-menu-highlight-height', `${item.height / scale}px`);
				node.setAttribute('data-menu-highlight', '');
				highlighted = row;
			};
			const keyInput = () => { lastInput.current = 'keyboard'; };
			const pointerInput = (event: PointerEvent) => {
				lastInput.current = event.pointerType === 'mouse' ? 'mouse' : 'touch';
				highlight(event);
			};
			const focusOut = (event: FocusEvent) => {
				if (!(event.relatedTarget instanceof Node) || !node.contains(event.relatedTarget)) clear();
			};
			node.addEventListener('pointerover', highlight);
			node.addEventListener('pointerdown', pointerInput);
			node.addEventListener('pointerleave', clear);
			node.addEventListener('focusin', highlight);
			node.addEventListener('focusout', focusOut);
			node.addEventListener('keydown', keyInput);
			cleanup = () => {
				node.removeEventListener('pointerover', highlight);
				node.removeEventListener('pointerdown', pointerInput);
				node.removeEventListener('pointerleave', clear);
				node.removeEventListener('focusin', highlight);
				node.removeEventListener('focusout', focusOut);
				node.removeEventListener('keydown', keyInput);
				clear();
			};
		}
		bind();
		return () => {
			cancelAnimationFrame(frame);
			cleanup();
		};
	}, [open]);

	return (
		<Dropdown
			menu={menu}
			trigger={['click']}
			placement={placement}
			disabled={disabled}
			autoFocus
			open={open}
			onOpenChange={changeOpen}
			transitionName=""
			classNames={{ root: 'anchored-menu' }}
			styles={{ root: { '--anchored-menu-hover': token.controlItemBgHover } as CSSProperties }}
			popupRender={(item) => isValidElement<{ ref?: Ref<MenuRef> }>(item) ? cloneElement(item, { ref: setMenuRef }) : item}
		>
			<Button
				{...button}
				ref={trigger}
				aria-haspopup="menu"
				aria-expanded={open}
				onPointerDownCapture={(event) => {
					lastInput.current = event.pointerType === 'mouse' ? 'mouse' : 'touch';
					button.onPointerDownCapture?.(event);
				}}
				onKeyDownCapture={(event) => {
					lastInput.current = 'keyboard';
					button.onKeyDownCapture?.(event);
				}}
			>
				{children}
			</Button>
		</Dropdown>
	);
}
