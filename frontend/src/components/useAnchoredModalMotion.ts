import type { ModalProps } from 'antd';
import { useLayoutEffect, useRef, useState } from 'react';
import { surfaceEasing, surfaceFrame, type SurfaceInput } from '../lib/ui/anchorMotion';
import type { PillBounds } from '../lib/ui/pillMotion';

export type ModalMotionOrigin = {
	trigger: HTMLElement;
	surface?: HTMLElement;
	input: SurfaceInput;
};

type Pair = readonly [source: string, destination: string];

function area(bounds: PillBounds | undefined): bounds is PillBounds {
	return !!bounds && bounds.width > 0 && bounds.height > 0;
}

function onScreen(element: HTMLElement | undefined) {
	if (!element?.isConnected) return;
	const bounds = element.getBoundingClientRect();
	const clip = element.closest('.ant-table-content')?.getBoundingClientRect();
	const left = Math.max(bounds.left, clip?.left ?? 0, 0);
	const right = Math.min(bounds.right, clip?.right ?? window.innerWidth, window.innerWidth);
	const top = Math.max(bounds.top, clip?.top ?? 0, 0);
	const bottom = Math.min(bounds.bottom, clip?.bottom ?? window.innerHeight, window.innerHeight);
	if (right > left && bottom > top) return { left, top, width: right - left, height: bottom - top };
}

function childFrame(pose: PillBounds, layout: PillBounds, surface: PillBounds, host: PillBounds): Keyframe {
	const x = surface.width / host.width;
	const y = surface.height / host.height;
	return {
		transformOrigin: 'top left',
		transform: `translate(${(pose.left - surface.left) / x - (layout.left - host.left)}px, ${(pose.top - surface.top) / y - (layout.top - host.top)}px) scale(${pose.width / (layout.width * x)}, ${pose.height / (layout.height * y)})`
	};
}

function connectedPhoto(source: HTMLElement, destination: HTMLElement) {
	const rowImage = source.querySelector('img');
	const detailImage = destination.querySelector('img');
	return !!rowImage?.complete && rowImage.naturalWidth > 0 && !!detailImage && (
		detailImage.complete && detailImage.naturalWidth > 0 ||
		(rowImage.currentSrc || rowImage.src) === (detailImage.currentSrc || detailImage.src)
	);
}

type Active = { clear: () => void };

export function useAnchoredModalMotion(
	open: boolean,
	origin: ModalMotionOrigin | undefined,
	pairs: readonly Pair[],
	fading: string
): Pick<ModalProps, 'open' | 'transitionName' | 'panelRef' | 'focusable' | 'keyboard' | 'styles'> {
	const [panel, setPanel] = useState<HTMLDivElement | null>(null);
	const [exiting, setExiting] = useState(false);
	const canAnimate = !!origin && typeof HTMLElement !== 'undefined' && !!HTMLElement.prototype.animate;
	const previousOpen = useRef(false);
	const active = useRef<Active | undefined>(undefined);

	useLayoutEffect(() => () => active.current?.clear(), []);

	useLayoutEffect(() => {
		if (!panel) return;
		const surface = panel.querySelector<HTMLElement>('.ant-modal-container') ?? panel;
		if (!origin || !canAnimate) {
			active.current?.clear();
			previousOpen.current = false;
			return;
		}
		if (open === previousOpen.current) return;
		previousOpen.current = open;
		if (open) setExiting(true);

		const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
		const reduced = preference.matches;
		const previous = active.current;
		const movingParts = pairs.map(([source, destination]) => ({
			source: origin.surface?.querySelector<HTMLElement>(source),
			destination: surface.querySelector<HTMLElement>(destination)
		}));
		const displayed = previous ? surface.getBoundingClientRect() : undefined;
		const displayedParts = movingParts.map(({ destination }) => previous ? destination?.getBoundingClientRect() : undefined);
		const accessories = Array.from(surface.querySelectorAll<HTMLElement>(fading));
		const opacities = previous ? accessories.map((node) => getComputedStyle(node).opacity) : [];
		const opacity = previous ? getComputedStyle(surface).opacity : undefined;
		previous?.clear();

		const layout = surface.getBoundingClientRect();
		const folded = onScreen(origin.surface) ?? onScreen(origin.trigger);
		surface.toggleAttribute('inert', !open);
		if (open) panel.querySelector<HTMLElement>('.ant-modal-close')?.focus({ preventScroll: true });
		else if (panel.contains(document.activeElement) && origin.trigger.isConnected) origin.trigger.focus({ preventScroll: true });

		if (!area(layout)) {
			setExiting(open);
			return;
		}
		const moving = !reduced && area(folded);
		const duration = reduced ? 150 : origin.input === 'touch' ? 480 : origin.input === 'mouse' ? 320 : 250;
		const start = area(displayed) ? displayed : open && moving ? folded : layout;
		const end = !open && moving ? folded : layout;
		const radius = getComputedStyle(surface).borderRadius;
		const frames = moving ? [
			{ ...surfaceFrame(start, layout), transformOrigin: 'top left', borderRadius: open && !displayed ? '0px' : radius },
			{ ...surfaceFrame(end, layout), transformOrigin: 'top left', borderRadius: open ? radius : '0px' }
		] : [{ opacity: opacity ?? (open ? 0 : 1) }, { opacity: open ? 1 : 0 }];
		const timing = { duration, easing: surfaceEasing, fill: 'both' } as const;
		const animation = surface.animate(frames, timing);
		const children: Animation[] = [];
		const restore: Array<() => void> = [];
		if (moving) {
			movingParts.forEach(({ source, destination }, index) => {
				if (!source || !destination) return;
				if ((source.matches('.album-thumbnail') || destination.matches('.album-thumbnail')) &&
					!connectedPhoto(source, destination)) return;
				const from = onScreen(source);
				const to = destination.getBoundingClientRect();
				if (!area(from) || !area(to)) return;
				const presented = displayedParts[index];
				children.push(destination.animate([
					childFrame(area(presented) ? presented : open ? from : to, to, start, layout),
					childFrame(open ? to : from, to, end, layout)
				], timing));
				const visibility = source.style.visibility;
				source.style.visibility = 'hidden';
				restore.push(() => { source.style.visibility = visibility; });
			});
			accessories.forEach((node, index) => {
				children.push(node.animate([
					{ opacity: opacities[index] ?? (open ? 0 : 1) },
					{ opacity: open ? 1 : 0 }
				], { delay: open ? duration / 2 : 0, duration: duration * (open ? 0.5 : 0.3), easing: 'ease-out', fill: 'both' }));
			});
		}
		children.forEach((child) => { void child.finished.catch(() => {}); });

		const finish = () => animation.finish();
		const finishReduced = () => { if (preference.matches) finish(); };
		window.addEventListener('resize', finish);
		preference.addEventListener('change', finishReduced);
		const presentation = {
			clear: () => {
				if (active.current === presentation) active.current = undefined;
				window.removeEventListener('resize', finish);
				preference.removeEventListener('change', finishReduced);
				animation.cancel();
				children.forEach((child) => child.cancel());
				restore.forEach((reset) => reset());
			}
		};
		active.current = presentation;
		void animation.finished.then(() => {
			if (active.current !== presentation) return;
			if (open) presentation.clear();
			else {
				window.removeEventListener('resize', finish);
				preference.removeEventListener('change', finishReduced);
				setExiting(false);
			}
		}, () => {});
	}, [canAnimate, fading, open, origin, pairs, panel]);

	if (!canAnimate) return { open };
	return {
		open: open || exiting,
		panelRef: setPanel,
		transitionName: '',
		focusable: { trap: open, focusTriggerAfterClose: false },
		keyboard: open,
		styles: { wrapper: { pointerEvents: open ? undefined : 'none' }, mask: { pointerEvents: open ? undefined : 'none' } }
	};
}
