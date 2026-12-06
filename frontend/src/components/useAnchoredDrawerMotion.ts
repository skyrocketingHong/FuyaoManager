import type { DrawerProps } from 'antd';
import { useLayoutEffect, useRef, type RefObject } from 'react';
import { surfaceEasing, surfaceFrame, type SurfaceInput } from '../lib/ui/anchorMotion';
import type { PillBounds } from '../lib/ui/pillMotion';

export type DrawerMotionOrigin = {
	element: HTMLElement;
	input: SurfaceInput;
	title?: HTMLElement;
	surface?: HTMLElement;
};

type Presentation = {
	node: HTMLElement;
	surface: Animation;
	content: Animation[];
	restoreSourceTitle?: () => void;
};

function area(rect: PillBounds | undefined): rect is PillBounds {
	return !!rect && rect.width > 0 && rect.height > 0;
}

function visibleBounds(element: HTMLElement | undefined) {
	if (!element?.isConnected) return;
	const bounds = element.getBoundingClientRect();
	const scroller = element.closest('.ant-table-content')?.getBoundingClientRect();
	const left = Math.max(bounds.left, scroller?.left ?? 0, 0);
	const top = Math.max(bounds.top, scroller?.top ?? 0, 0);
	const right = Math.min(bounds.right, scroller?.right ?? window.innerWidth, window.innerWidth);
	const bottom = Math.min(bounds.bottom, scroller?.bottom ?? window.innerHeight, window.innerHeight);
	if (right > left && bottom > top) return { left, top, width: right - left, height: bottom - top };
}

function titleFrame(position: PillBounds, layout: PillBounds, surface: PillBounds, drawer: PillBounds): Keyframe {
	const x = surface.width / drawer.width;
	const y = surface.height / drawer.height;
	return {
		transformOrigin: 'top left',
		transform: `translate(${(position.left - surface.left) / x - (layout.left - drawer.left)}px, ${(position.top - surface.top) / y - (layout.top - drawer.top)}px) scale(${position.width / (layout.width * x)}, ${position.height / (layout.height * y)})`
	};
}

function duration(input: SurfaceInput) {
	return input === 'touch' ? 450 : input === 'mouse' ? 300 : 225;
}

export function useAnchoredDrawerMotion(
	origin: DrawerMotionOrigin | undefined,
	titleRef: RefObject<HTMLElement | null>,
	closeInput: RefObject<SurfaceInput | undefined>
): DrawerProps['motion'] {
	const current = useRef<Presentation | undefined>(undefined);

	useLayoutEffect(() => {
		if (!origin) return;
		const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
		const settle = () => current.current?.surface.finish();
		const settleReduced = () => {
			if (preference.matches) settle();
		};
		window.addEventListener('resize', settle);
		preference.addEventListener('change', settleReduced);
		return () => {
			window.removeEventListener('resize', settle);
			preference.removeEventListener('change', settleReduced);
		};
	}, [origin]);

	useLayoutEffect(() => () => clear(current.current), []);

	function clear(presentation: Presentation | undefined) {
		if (!presentation) return;
		if (current.current === presentation) current.current = undefined;
		presentation.surface.cancel();
		presentation.content.forEach((animation) => animation.cancel());
		presentation.restoreSourceTitle?.();
		presentation.node.removeAttribute('inert');
	}

	function play(node: HTMLElement, opening: boolean) {
		if (!origin || !node?.animate) return;
		const title = titleRef.current;
		if (opening) {
			title?.focus({ preventScroll: true });
			closeInput.current = undefined;
		}

		const active = current.current;
		const displayed = active?.node === node ? node.getBoundingClientRect() : undefined;
		const displayedTitle = displayed && title?.getBoundingClientRect();
		const displayedOpacity = displayed && getComputedStyle(node).opacity;
		const displayedRadius = displayed && getComputedStyle(node).borderRadius;
		const accessory = Array.from(node.querySelectorAll<HTMLElement>('.ant-drawer-body, .ant-drawer-close'));
		const accessoryOpacity = displayed && accessory.map((element) => getComputedStyle(element).opacity);
		clear(active);

		const layout = node.getBoundingClientRect();
		const folded = visibleBounds(origin.surface) ?? visibleBounds(origin.element);
		const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		if (!area(layout)) return;
		node.toggleAttribute('inert', !opening);
		const moving = !reduced && area(folded);
		const milliseconds = reduced ? 150 : duration(opening ? origin.input : (closeInput.current ?? origin.input));
		const start = area(displayed) ? displayed : opening && moving ? folded : layout;
		const end = !opening && moving ? folded : layout;
		const radius = getComputedStyle(node).borderRadius;
		const frames = moving ? [
			{ ...surfaceFrame(start, layout), transformOrigin: 'top left', borderRadius: displayedRadius || (opening ? '0px' : radius) },
			{ ...surfaceFrame(end, layout), transformOrigin: 'top left', borderRadius: opening ? radius : '0px' }
		] : [{ opacity: displayedOpacity || (opening ? 0 : 1) }, { opacity: opening ? 1 : 0 }];
		const timing = { duration: milliseconds, easing: surfaceEasing, fill: 'both' } as const;
		const surface = node.animate(frames, timing);
		const content: Animation[] = [];
		let restoreSourceTitle: (() => void) | undefined;

		if (moving) {
			const target = title?.getBoundingClientRect();
			const source = origin.title && visibleBounds(origin.title);
			if (title && origin.title && area(target) && area(source)) {
				const startTitle = area(displayedTitle) ? displayedTitle : opening ? source : target;
				content.push(title.animate([
					titleFrame(startTitle, target, start, layout),
					titleFrame(opening ? target : source, target, end, layout)
				], timing));
				const text = origin.title;
				const previous = text.style.color;
				text.style.color = 'transparent';
				restoreSourceTitle = () => { text.style.color = previous; };
			}
			accessory.forEach((element, index) => {
				content.push(element.animate([
					{ opacity: (accessoryOpacity && accessoryOpacity[index]) || (opening ? 0 : 1) },
					{ opacity: opening ? 1 : 0 }
				], {
					delay: opening ? milliseconds / 2 : 0,
					duration: opening ? milliseconds / 2 : milliseconds * 0.3,
					fill: 'both',
					easing: 'ease-out'
				}));
			});
		}
		content.forEach((animation) => { void animation.finished.catch(() => {}); });

		const presentation = { node, surface, content, restoreSourceTitle };
		current.current = presentation;
		return surface.finished.then(() => {
			// Drawer keeps the final exit frame until its own afterOpenChange cleanup.
			if (opening && current.current === presentation) clear(presentation);
		}, () => {});
	}

	if (!origin || typeof HTMLElement === 'undefined' || !HTMLElement.prototype.animate) return;
	// The public prepare hooks also run with Ant Design motion disabled.
	// Waiting here retains the portal for the exit while open/focus update normally.
	return {
		motionName: '',
		onAppearPrepare: (node) => play(node, true),
		onEnterPrepare: (node) => play(node, true),
		onLeavePrepare: (node) => play(node, false)
	};
}
