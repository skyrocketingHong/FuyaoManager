import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useUiDefaults } from "../components/hostDefaults";
import type { FocusEvent, KeyboardEvent, PointerEvent } from 'react';
import { flushSync } from 'react-dom';


const duration = 200;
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
	pickup: number;
	pointer?: {
		id: number;
		origin: number;
		clientY: number;
		clientX: number;
		kind: string;
		lastTime?: number;
		velocity: number;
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
	const slot = Math.max(-from * pitch, Math.min((items.length - 1 - from) * pitch, offset));
	const over = offset - slot;
	drag.offset = drag.pointer ? slot + over / (1 + Math.abs(over) / pitch) : slot;
	row.style.translate = translate(drag.offset);
	const to = from + Math.round(slot / pitch);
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

export interface ReorderMessages {
  cancelled: (name: string) => string;
  dropped: (name: string, position: number, total: number) => string;
  picked: (name: string, position: number, total: number) => string;
  moved: (name: string, position: number, total: number) => string;
}

const defaultMessages: ReorderMessages = {
  cancelled: (name) => `已取消调整 ${name} 的顺序。`,
  dropped: (name, position, total) => `已放下 ${name}，当前第 ${position} 项，共 ${total} 项。`,
  picked: (name, position, total) => `已拿起 ${name}，当前第 ${position} 项，共 ${total} 项。用上下方向键移动。`,
  moved: (name, position, total) => `${name} 将移至第 ${position} 项，共 ${total} 项。`
};

export function useReorder(enabled: boolean, onMove: (from: number, to: number, group?: string) => void, messages?: Partial<ReorderMessages>) {
  const defaults = useUiDefaults();
  const msg: ReorderMessages = { ...defaultMessages, ...defaults.labels?.reorderMessages, ...messages };
	const listRef = useRef<HTMLDivElement>(null);
	const onMoveRef = useRef(onMove);
	onMoveRef.current = onMove;
	const active = useRef<Drag>(undefined);
	const landing = useRef(new Map<HTMLElement, Animation>());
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
		drag.list.style.removeProperty('--reorder-duration');
		drag.row.removeAttribute('data-lifted');
		drag.row.style.removeProperty('transform-origin');
		drag.handle.setAttribute('aria-pressed', 'false');
		for (const item of drag.items) item.style.removeProperty('translate');
		if (drag.pointer?.frame !== undefined) window.cancelAnimationFrame(drag.pointer.frame);
		if (drag.pointer && drag.handle.hasPointerCapture(drag.pointer.id)) {
			drag.handle.releasePointerCapture(drag.pointer.id);
		}
	}

	function cancel(animate = true) {
		const drag = active.current;
		if (!drag) return;
		const picked = drag.pointer?.dragging !== false;
		if (animate && picked) settle(drag.items, () => clear(drag), dragDuration(drag), drag.row, drag.pointer?.velocity);
		else clear(drag);
		if (picked) {
			announce(msg.cancelled(drag.name));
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
			msg.dropped(name, to + 1, total),
			restoredFocus
		);
	}

	function moveTo(handle: HTMLElement, to: number, name: string, event: MouseEvent | globalThis.KeyboardEvent) {
		const list = listRef.current;
		const row = handle.closest<HTMLElement>('.reorder-item');
		if (!list || !row || !list.contains(row)) return;
		const group = row.dataset.reorderGroup;
		const items = reorderRows(list, group);
		const from = items.indexOf(row);
		if (from < 0 || from === to || to < 0 || to >= items.length) return;
		const pointer = (event as globalThis.PointerEvent).pointerType;
		const time = event.type === 'keydown' || ('detail' in event && event.detail === 0)
			? 150 : pointer === 'touch' || pointer === 'pen' ? 300 : duration;
		settle(items, () => {
			cancel(false);
			commitOrder(handle, name, group, from, to, items.length, true);
		}, time);
		handle.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
	}

	function drop(drag: Drag) {
		if (active.current !== drag) return;
		const { row, handle, name, group, from, to, items } = drag;
		const focused = document.activeElement === handle;
		settle(items, () => {
			clear(drag);
			commitOrder(handle, name, group, from, to, items.length, focused);
		}, dragDuration(drag), row, drag.pointer?.velocity);
	}

	function dragDuration(drag: Drag) {
		if (!drag.pointer) return 150;
		return drag.pointer.kind === 'touch' || drag.pointer.kind === 'pen' ? 300 : duration;
	}

	function cancelLanding() {
		for (const animation of landing.current.values()) animation.cancel();
		landing.current.clear();
	}

	function settle(
		items: HTMLElement[],
		update: () => void,
		duration: number,
		lifted?: HTMLElement,
		velocity = 0
	) {
		const reduce = window.matchMedia(reducedMotion).matches;
		const before = items.filter((row) => typeof row.animate === 'function').map((row) => {
			const bounds = row.getBoundingClientRect();
			return { row, bounds, scale: row.offsetHeight ? bounds.height / row.offsetHeight : row === lifted && !reduce ? 0.82 : 1 };
		});
		cancelLanding();
		update();

		const ending = before.filter(({ row }) => row.isConnected).map((start) => ({
			...start,
			end: start.row.getBoundingClientRect()
		}));
		for (const { row, bounds, scale, end } of ending) {
			const dx = (bounds.left + bounds.right - end.left - end.right) / 2;
			const delta = (bounds.top + bounds.bottom - end.top - end.bottom) / 2;
			const changed = Math.abs(dx) > 0.5 || Math.abs(delta) > 0.5 || Math.abs(scale - 1) > 0.005;
			if (!changed) continue;
			const liftScale = scale;
			const frame = (offset: number, size: number, progress: number, x: number): Keyframe => ({
				offset: progress,
				transformOrigin: 'center',
				translate: `${x}px ${offset}px`,
				scale: size
			});
			// Use the release velocity as the initial derivative of the landing position.
			const momentum = row === lifted ? velocity * duration : 0;
			const first = frame(delta, liftScale, 0, dx);
			const last = frame(0, 1, 1, 0);
			const frames = momentum ? [first, ...[0.16, 0.35, 0.65].map((progress) => {
				const remaining = Math.exp(-7.5 * progress);
				return frame((delta + (momentum + 7.5 * delta) * progress) * remaining,
					1 + (liftScale - 1) * remaining, progress, dx * remaining);
			}), last] : [first, last];
			try {
				const animation = row.animate(reduce ? [{ opacity: 0.55 }, { opacity: 1 }] : frames, {
					duration: reduce ? 150 : duration,
					easing: momentum && !reduce ? 'linear' : 'ease-in-out'
				});
				landing.current.set(row, animation);
				animation.onfinish = () => {
					if (landing.current.get(row) === animation) landing.current.delete(row);
				};
			} catch {
				// The committed row is already in its final position.
			}
		}
	}

	function begin(handle: HTMLElement, name: string, pointer?: PointerEvent<HTMLElement>) {
		if (active.current) return;
		const list = listRef.current;
		const row = handle.closest<HTMLElement>('.reorder-item');
		if (!list || !row) return;
		const group = row.dataset.reorderGroup;
		const items = reorderRows(list, group);
		const from = items.indexOf(row);
		if (from === -1 || items.length < 2) return;
		const bounds = items.map((item) => item.getBoundingClientRect());
		const first = bounds[0];
		const firstTop = items[0].offsetTop;
		const pitch = items[1].offsetTop - firstTop || bounds[1].top - first.top;
		const height = items[0].offsetHeight || first.height;
		if (
			!(height > 0 && pitch > 0) ||
			bounds.some(
				(rect, index) =>
					Math.abs((items[index].offsetHeight || rect.height) - height) > 0.5 ||
					Math.abs((items[index].offsetHeight ? items[index].offsetTop - firstTop : rect.top - first.top) - index * pitch) > 0.5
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
				clientX: pointer.clientX,
				kind: pointer.pointerType,
				lastTime: pointer.timeStamp,
				velocity: 0,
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
			pickup: 0,
			pointer: tracking
		};
		active.current = drag;
		if (!tracking) lift(drag);
	}

	function lift(drag: Drag) {
		const from = landing.current.has(drag.row) ? drag.row.getBoundingClientRect() : undefined;
		cancelLanding();
		const end = drag.row.getBoundingClientRect();
		drag.pickup = from ? (from.top + from.bottom - end.top - end.bottom) / 2 : 0;
		if (drag.pointer) {
			const originX = Math.max(0, Math.min(end.width, drag.pointer.clientX - end.left));
			const originY = Math.max(0, Math.min(end.height, drag.pointer.clientY - end.top - drag.pickup));
			drag.row.style.transformOrigin = `${originX}px ${originY}px`;
		}
		drag.list.setAttribute('data-reordering', '');
		drag.list.style.setProperty('--reorder-duration', `${dragDuration(drag)}ms`);
		drag.row.setAttribute('data-lifted', '');
		drag.handle.setAttribute('aria-pressed', 'true');
		announce(msg.picked(drag.name, drag.from + 1, drag.items.length));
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

	function movePointer(drag: Drag, clientY: number, time?: number) {
		const pointer = drag.pointer!;
		if (time !== undefined && pointer.lastTime !== undefined && time > pointer.lastTime) {
			const elapsed = time - pointer.lastTime;
			if (elapsed > 80) pointer.velocity = 0;
			else if (clientY !== pointer.clientY) pointer.velocity = Math.max(-3, Math.min(3, (clientY - pointer.clientY) / elapsed));
		}
		if (time !== undefined) pointer.lastTime = time;
		pointer.clientY = clientY;
		const offset = clientY - pointer.anchor.getBoundingClientRect().top - pointer.origin;
		if (!pointer.dragging) {
			if (Math.abs(offset) < dragThreshold) return;
			pointer.dragging = true;
			suppressMenuClick.current = true;
			lift(drag);
			pointer.frame = window.requestAnimationFrame(() => scrollAtEdge(drag));
		}
		if (position(drag, offset + drag.pickup)) {
			announce(msg.moved(drag.name, drag.to + 1, drag.items.length));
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
					msg.moved(drag.name, drag.to + 1, drag.items.length)
				);
			}
		}
	}

	useLayoutEffect(() => {
		const drag = active.current;
		if (!drag) return;
		const items = reorderRows(drag.list, drag.group);
		if (!enabled || items.length !== drag.items.length || drag.items.some((item, index) => item !== items[index])) {
			cancel(false);
		}
	});

	useEffect(() => {
		const motion = window.matchMedia(reducedMotion);
		const interrupt = () => {
			cancel(false);
			cancelLanding();
		};
		const motionChanged = () => {
			if (motion.matches) cancelLanding();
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
			cancelLanding();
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
				if (drag) movePointer(drag, event.clientY, event.timeStamp);
			},
			onPointerUp: (event: PointerEvent<HTMLElement>) => {
				const drag = pointerDrag(event);
				if (!drag) return;
				movePointer(drag, event.clientY, event.timeStamp);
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
