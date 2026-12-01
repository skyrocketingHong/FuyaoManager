import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { FocusEvent, KeyboardEvent, PointerEvent } from 'react';
import { flushSync } from 'react-dom';
import { t } from '../i18n/index';

const duration = 200;
const easing = 'cubic-bezier(0.2, 0, 0, 1)';
const reducedMotion = '(prefers-reduced-motion: reduce)';
const dragThreshold = 5;

interface Drag {
	list: HTMLDivElement;
	items: HTMLElement[];
	row: HTMLElement;
	handle: HTMLElement;
	name: string;
	group?: string;
	from: number;
	to: number;
	pitch: number;
	offset: number;
	pointer?: {
		id: number;
		origin: number;
		clientY: number;
		anchor: HTMLElement;
		scroller: HTMLElement;
		dragging: boolean;
		frame?: number;
	};
}

function translate(offset: number) {
	return `0px ${offset}px`;
}

// Rows carry their reorder scope in data-reorder-group; a drag or move never
// crosses from one group into another (a tree table holds several).
function reorderRows(list: HTMLElement, group?: string) {
	const rows = Array.from(list.querySelectorAll<HTMLElement>('.reorder-item'));
	return group === undefined ? rows : rows.filter((row) => row.dataset.reorderGroup === group);
}

function position(drag: Drag, offset: number) {
	const { from, items, pitch, row } = drag;
	drag.offset = Math.max(-from * pitch, Math.min((items.length - 1 - from) * pitch, offset));
	row.style.translate = translate(drag.offset);
	const to = from + Math.round(drag.offset / pitch);
	if (drag.to === to) return false;
	drag.to = to;
	items.forEach((item, index) => {
		if (index === from) return;
		const shift = index > from && index <= to ? -pitch : index < from && index >= to ? pitch : 0;
		item.style.translate = shift ? translate(shift) : '';
	});
	return true;
}

function scrollContainer(row: HTMLElement) {
	for (let node = row.parentElement; node; node = node.parentElement) {
		if (node.scrollHeight > node.clientHeight && /^(auto|scroll|overlay)$/.test(getComputedStyle(node).overflowY)) {
			return node;
		}
	}
	return (document.scrollingElement as HTMLElement | null) ?? document.documentElement;
}

export function useReorder(enabled: boolean, onMove: (from: number, to: number, group?: string) => void) {
	const listRef = useRef<HTMLDivElement>(null);
	const onMoveRef = useRef(onMove);
	onMoveRef.current = onMove;
	const active = useRef<Drag>(undefined);
	const landing = useRef<Animation>(undefined);
	const suppressMenuClick = useRef(false);
	const instructionsId = useId();
	const [announcement, setAnnouncement] = useState('');
	const announcementTimer = useRef<number>(undefined);

	function announce(message: string, afterFocus = false) {
		window.clearTimeout(announcementTimer.current);
		if (afterFocus) {
			setAnnouncement('');
			announcementTimer.current = window.setTimeout(() => setAnnouncement(message), 500);
		} else {
			setAnnouncement((previous) => (previous === message ? `${message}\u200b` : message));
		}
	}

	function clear(drag: Drag) {
		active.current = undefined;
		drag.list.removeAttribute('data-reordering');
		drag.row.removeAttribute('data-lifted');
		drag.handle.setAttribute('aria-pressed', 'false');
		for (const item of drag.items) item.style.removeProperty('translate');
		if (drag.pointer?.frame !== undefined) window.cancelAnimationFrame(drag.pointer.frame);
		if (drag.pointer && drag.handle.hasPointerCapture(drag.pointer.id)) {
			drag.handle.releasePointerCapture(drag.pointer.id);
		}
	}

	function cancel() {
		const drag = active.current;
		if (!drag) return;
		clear(drag);
		if (drag.pointer?.dragging !== false) {
			announce(t('reorder.cancelled', { name: drag.name }));
		}
	}

	function commitOrder(handle: HTMLElement, name: string, group: string | undefined, from: number, to: number, total: number, focus: boolean) {
		let restoredFocus = false;
		if (from !== to) {
			// React owns row order. Commit the new order with the transform cleanup
			// before paint, then restore focus if moving the keyed node blurred it.
			flushSync(() => onMoveRef.current(from, to, group));
			if (focus && document.activeElement !== handle) {
				handle.focus({ preventScroll: true });
				restoredFocus = true;
			}
		}
		announce(
			t('reorder.dropped', { name, position: to + 1, total }),
			restoredFocus
		);
	}

	function moveTo(from: number, to: number, name: string) {
		const list = listRef.current;
		if (!list) return;
		const scoped = reorderRows(list);
		const group = scoped[from]?.dataset.reorderGroup;
		const items = reorderRows(list, group);
		const handle = items[from]?.querySelector<HTMLElement>('.reorder-handle');
		if (!handle || from === to || to < 0 || to >= items.length) return;
		cancel();
		commitOrder(handle, name, group, from, to, items.length, true);
		handle.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
	}

	function drop(drag: Drag) {
		if (active.current !== drag) return;
		const { row, handle, name, group, from, to, items } = drag;
		const focused = document.activeElement === handle;
		const animate = !window.matchMedia(reducedMotion).matches && typeof row.animate === 'function';
		const start = animate ? row.getBoundingClientRect().top : 0;
		clear(drag);
		commitOrder(handle, name, group, from, to, items.length, focused);
		if (!animate || !row.isConnected) return;

		const offset = start - row.getBoundingClientRect().top;
		try {
			const animation = row.animate(
				[{ translate: translate(offset), scale: 1.04 }, { translate: 'none', scale: 1 }],
				{ duration, easing }
			);
			landing.current = animation;
			animation.onfinish = () => {
				if (landing.current === animation) landing.current = undefined;
			};
		} catch {
			// The order has already been applied if individual transforms are unavailable.
		}
	}

	function begin(handle: HTMLElement, name: string, pointer?: PointerEvent<HTMLElement>) {
		if (active.current) return;
		landing.current?.cancel();
		landing.current = undefined;
		const list = listRef.current;
		const row = handle.closest<HTMLElement>('.reorder-item');
		if (!list || !row) return;
		const group = row.dataset.reorderGroup;
		const items = reorderRows(list, group);
		const from = items.indexOf(row);
		if (from === -1 || items.length < 2) return;
		const bounds = items.map((item) => item.getBoundingClientRect());
		const first = bounds[0];
		const pitch = bounds[1].top - first.top;
		if (
			!(first.height > 0 && pitch > 0) ||
			bounds.some(
				(rect, index) =>
					Math.abs(rect.height - first.height) > 0.5 ||
					Math.abs(rect.top - first.top - index * pitch) > 0.5
			)
		)
			return;

		let tracking: Drag['pointer'];
		if (pointer) {
			try {
				handle.setPointerCapture(pointer.pointerId);
			} catch {
				return;
			}
			const anchor = row.parentElement ?? list;
			tracking = {
				id: pointer.pointerId,
				origin: pointer.clientY - anchor.getBoundingClientRect().top,
				clientY: pointer.clientY,
				anchor,
				scroller: scrollContainer(row),
				dragging: false
			};
		}
		const drag: Drag = {
			list,
			items,
			row,
			handle,
				name,
				group,
				from,
				to: from,
				pitch,
			offset: 0,
			pointer: tracking
		};
		active.current = drag;
		if (!tracking) lift(drag);
	}

	function lift(drag: Drag) {
		drag.list.setAttribute('data-reordering', '');
		drag.row.setAttribute('data-lifted', '');
		drag.handle.setAttribute('aria-pressed', 'true');
		announce(t('reorder.picked', {
			name: drag.name,
			position: drag.from + 1,
			total: drag.items.length
		}));
	}

	function activate(handle: HTMLElement, name: string) {
		const drag = active.current;
		if (drag?.handle === handle && !drag.pointer) drop(drag);
		else begin(handle, name);
	}

	function pointerDrag(event: PointerEvent<HTMLElement>) {
		const drag = active.current;
		if (
			drag?.handle === event.currentTarget &&
			drag.pointer?.id === event.pointerId
		) {
			return drag;
		}
	}

	function movePointer(drag: Drag, clientY: number) {
		const pointer = drag.pointer!;
		pointer.clientY = clientY;
		const offset = clientY - pointer.anchor.getBoundingClientRect().top - pointer.origin;
		if (!pointer.dragging) {
			if (Math.abs(offset) < dragThreshold) return;
			pointer.dragging = true;
			suppressMenuClick.current = true;
			lift(drag);
			pointer.frame = window.requestAnimationFrame(() => scrollAtEdge(drag));
		}
		if (position(drag, offset)) {
			announce(t('reorder.moved', { name: drag.name, position: drag.to + 1, total: drag.items.length }));
		}
	}

	function scrollAtEdge(drag: Drag) {
		const pointer = drag.pointer;
		if (active.current !== drag || !pointer?.dragging) return;
		const { clientY, scroller } = pointer;
		const viewport = scroller === document.scrollingElement || scroller === document.documentElement;
		const bounds = viewport ? { top: 0, bottom: window.innerHeight } : scroller.getBoundingClientRect();
		const top = Math.max(0, bounds.top);
		const bottom = Math.min(window.innerHeight, bounds.bottom);
		const edge = Math.min(44, Math.max(0, (bottom - top) / 2));
		const speed = (distance: number) => Math.min(14, Math.max(0, (edge - distance) / 3));
		const delta = speed(bottom - clientY) - speed(clientY - top);
		if (edge && delta) {
			const before = scroller.scrollTop;
			scroller.scrollTop += delta;
			if (scroller.scrollTop !== before) movePointer(drag, clientY);
		}
		pointer.frame = window.requestAnimationFrame(() => scrollAtEdge(drag));
	}

	function keyDown(event: KeyboardEvent<HTMLElement>, name: string, openMenu: () => void) {
		const { key, currentTarget: handle } = event;
		const drag = active.current;
		if (key === 'Escape' && drag?.handle === handle) {
			event.preventDefault();
			cancel();
		} else if (key === ' ' || key === 'Enter') {
			event.preventDefault();
			if (!event.repeat) activate(handle, name);
		} else if (key === 'ArrowDown' && !drag) {
			event.preventDefault();
			openMenu();
		} else if (
			drag?.handle === handle &&
			!drag.pointer &&
			(key === 'ArrowUp' || key === 'ArrowDown')
		) {
			event.preventDefault();
			if (position(drag, drag.offset + (key === 'ArrowDown' ? drag.pitch : -drag.pitch))) {
				drag.row.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
				announce(
					t('reorder.moved', { name, position: drag.to + 1, total: drag.items.length })
				);
			}
		}
	}

	useLayoutEffect(() => {
		const drag = active.current;
		if (!drag) return;
		const items = reorderRows(drag.list, drag.group);
		if (!enabled || items.length !== drag.items.length || drag.items.some((item, index) => item !== items[index])) {
			cancel();
		}
	});

	useEffect(() => {
		const motion = window.matchMedia(reducedMotion);
		const interrupt = () => cancel();
		const motionChanged = () => {
			if (motion.matches) landing.current?.cancel();
		};
		const scrolled = () => {
			const drag = active.current;
			if (drag?.pointer?.dragging) movePointer(drag, drag.pointer.clientY);
		};
		window.addEventListener('resize', interrupt);
		window.addEventListener('blur', interrupt);
		window.addEventListener('scroll', scrolled, true);
		motion.addEventListener('change', motionChanged);
		return () => {
			window.removeEventListener('resize', interrupt);
			window.removeEventListener('blur', interrupt);
			window.removeEventListener('scroll', scrolled, true);
			motion.removeEventListener('change', motionChanged);
			window.clearTimeout(announcementTimer.current);
			landing.current?.cancel();
			if (active.current) clear(active.current);
		};
		// The list is remounted when its content scope changes.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	function handleProps(name: string, openMenu: () => void) {
		return {
			'aria-pressed': false,
			'aria-describedby': instructionsId,
			onPointerDown: (event: PointerEvent<HTMLElement>) => {
				if (event.button !== 0 || !event.isPrimary) return;
				suppressMenuClick.current = false;
				const drag = active.current;
				if (drag && !drag.pointer) cancel();
				begin(event.currentTarget, name, event);
			},
			onPointerMove: (event: PointerEvent<HTMLElement>) => {
				const drag = pointerDrag(event);
				if (drag) movePointer(drag, event.clientY);
			},
			onPointerUp: (event: PointerEvent<HTMLElement>) => {
				const drag = pointerDrag(event);
				if (!drag) return;
				movePointer(drag, event.clientY);
				if (drag.pointer?.dragging) drop(drag);
				else clear(drag);
			},
			onPointerCancel: (event: PointerEvent<HTMLElement>) => {
				if (pointerDrag(event)) cancel();
			},
			onLostPointerCapture: (event: PointerEvent<HTMLElement>) => {
				if (pointerDrag(event)) cancel();
			},
			onKeyDown: (event: KeyboardEvent<HTMLElement>) => keyDown(event, name, openMenu),
			onClick: () => { suppressMenuClick.current = false; },
			onBlur: (event: FocusEvent<HTMLElement>) => {
				const drag = active.current;
				if (drag?.handle === event.currentTarget && !drag.pointer) cancel();
			}
		};
	}

	return { listRef, instructionsId, announcement, handleProps, canOpenMenu: () => !suppressMenuClick.current, moveTo };
}
