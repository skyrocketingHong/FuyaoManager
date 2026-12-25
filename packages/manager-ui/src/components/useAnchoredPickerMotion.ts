import { useCallback, useId, useLayoutEffect, useRef } from 'react';
import { surfaceDuration, surfaceEasing, surfaceFrame, type SurfaceInput } from '../motion/anchorMotion';
import type { PillBounds } from '../motion/pillBounds';
import '../styles/anchored-picker.css';

type PickerRef = { nativeElement: HTMLElement };

function foldedAt(control: DOMRect, popup: DOMRect): PillBounds {
	const height = Math.min(8, control.height);
	const width = Math.min(control.width, popup.width);
	const right = Math.abs(control.right - popup.right) < Math.abs(control.left - popup.left);
	return {
		left: right ? control.right - width : control.left,
		top: popup.bottom <= control.top + control.height / 2 ? control.top - height : control.bottom,
		width,
		height
	};
}

function visibleRows(popup: HTMLElement) {
	const windowBounds = (popup.querySelector('.ant-select-dropdown-list-holder') ?? popup).getBoundingClientRect();
	return Array.from(popup.querySelectorAll<HTMLElement>(
		'.ant-select-item-option, .ant-picker-content tr, .ant-picker-time-panel-column'
	)).filter((node) => {
		const { top, bottom } = node.getBoundingClientRect();
		return bottom > windowBounds.top && top < windowBounds.bottom;
	});
}

export function useAnchoredPickerMotion() {
	const popupId = `anchored-picker-${useId()}`;
	const trigger = useRef<HTMLElement>(null);
	const input = useRef<SurfaceInput>('keyboard');
	const frame = useRef(0);
	const animation = useRef<Animation | undefined>(undefined);
	const rowAnimations = useRef<Animation[]>([]);
	const cancelBinding = useRef<(() => void) | undefined>(undefined);
	const stopPreference = useRef<(() => void) | undefined>(undefined);
	const popupElement = () => document.getElementsByClassName(popupId)[0] as HTMLElement | undefined;

	const setRef = useCallback((control: PickerRef | null) => {
		cancelBinding.current?.();
		const node = control?.nativeElement;
		trigger.current = node ?? null;
		if (!node) return;
		const onPointer = (event: PointerEvent) => {
			input.current = event.pointerType === 'mouse' ? 'mouse' : 'touch';
		};
		const onKey = () => { input.current = 'keyboard'; };
		node.addEventListener('pointerdown', onPointer, true);
		node.addEventListener('keydown', onKey, true);
		cancelBinding.current = () => {
			node.removeEventListener('pointerdown', onPointer, true);
			node.removeEventListener('keydown', onKey, true);
		};
	}, []);

	function stop() {
		cancelAnimationFrame(frame.current);
		animation.current?.cancel();
		animation.current = undefined;
		rowAnimations.current.forEach((row) => row.cancel());
		rowAnimations.current = [];
		stopPreference.current?.();
		stopPreference.current = undefined;
	}

	useLayoutEffect(() => () => {
		stop();
		cancelBinding.current?.();
	}, []);

	function changeOpen(open: boolean) {
		const current = popupElement();
		const presented = animation.current && current?.getBoundingClientRect();
		const presentedOpacity = animation.current && current ? getComputedStyle(current).opacity : undefined;
		cancelAnimationFrame(frame.current);
		const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
		const reduced = preference.matches;
		const duration = reduced ? 150 : surfaceDuration(input.current);
		let attempts = 0;

		function play() {
			const popup = popupElement();
			const source = trigger.current?.getBoundingClientRect();
			if (open && (!popup || popup.getBoundingClientRect().right < 0) && attempts++ < 6) {
				frame.current = requestAnimationFrame(play);
				return;
			}
			if (!popup || !source || !popup.animate) return;

			popup.toggleAttribute('data-picker-exiting', !open);
			popup.toggleAttribute('inert', !open);
			popup.style.setProperty('--anchored-picker-duration', `${duration}ms`);
			const initial = presented?.width && presented.height ? presented : undefined;
			const rows = reduced ? [] : visibleRows(popup);
			const opacities = rowAnimations.current.length ? rows.map((row) => getComputedStyle(row).opacity) : [];
			stop();
			const terminal = popup.getBoundingClientRect();
			if (!terminal.width || !terminal.height || !source.width || !source.height) {
				popup.removeAttribute('data-picker-exiting');
				return;
			}
			const folded = foldedAt(source, terminal);
			const frames = reduced
				? [{ opacity: presentedOpacity ?? (open ? 0 : 1) }, { opacity: open ? 1 : 0 }]
				: [surfaceFrame(initial ?? (open ? folded : terminal), terminal), surfaceFrame(open ? terminal : folded, terminal)];
			const movement = popup.animate(frames, { duration, easing: reduced ? 'ease-out' : surfaceEasing, fill: 'both' });
			animation.current = movement;
			rowAnimations.current = rows.map((row, index) => {
				const delay = open ? Math.min(duration - 35, duration / 2 + index * 25) : 0;
				const fade = row.animate([{ opacity: opacities[index] ?? (open ? 0 : 1) }, { opacity: open ? 1 : 0 }], {
					delay, duration: open ? duration - delay : duration * 0.3, easing: 'ease-out', fill: 'both'
				});
				void fade.finished.catch(() => {});
				return fade;
			});

			const finish = () => movement.finish();
			const preferenceChanged = () => { if (preference.matches) finish(); };
			window.addEventListener('resize', finish);
			preference.addEventListener('change', preferenceChanged);
			stopPreference.current = () => {
				window.removeEventListener('resize', finish);
				preference.removeEventListener('change', preferenceChanged);
			};
			const settle = () => {
				if (animation.current !== movement) return;
				popup.removeAttribute('data-picker-exiting');
				stop();
			};
			void movement.finished.then(settle, settle);
		}
		if (current) current.style.setProperty('--anchored-picker-duration', `${duration}ms`);
		frame.current = requestAnimationFrame(play);
	}

	return typeof HTMLElement !== 'undefined' && typeof HTMLElement.prototype.animate === 'function'
		? { ref: setRef, classNames: { popup: { root: `anchored-picker ${popupId}` } }, onOpenChange: changeOpen }
		: {};
}
