import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { TableRef } from 'antd';
import { currentAuthGeneration } from '../api/client';
import { subscribeSession } from '../session/index';
import { useReducedMotion } from './useReducedMotion';

type Row = {
	element: HTMLTableRowElement;
	bounds: DOMRect;
	visible: boolean;
	opacity: number;
	cells: number[];
};

type Snapshot = {
	table: HTMLElement;
	host: Element;
	viewport: DOMRect;
	clip: { top: number; left: number; right: number; bottom: number };
	rows: Map<string, Row>;
};

type RowPosition = Pick<Row, 'bounds' | 'visible' | 'opacity'>;
type Geometry = { viewport: DOMRect; rows: ReadonlyMap<string, RowPosition> };

type MotionMode = 'presence' | 'reorder' | 'query' | 'off';
type QueryState = 'loading' | 'ready' | 'failed';

function snapshotGeometry(source: Snapshot): Geometry {
	const rows = new Map<string, RowPosition>();
	for (const [key, { bounds, opacity, visible }] of source.rows) {
		rows.set(key, { bounds, opacity, visible });
	}
	return { viewport: source.viewport, rows };
}

type Pending = {
	generation: number;
	scope: string;
	revision: string | number;
	geometry?: Geometry;
	visualSource?: Snapshot;
	anchorKey?: string;
	keyboard: boolean;
};

type Playing = {
	element: HTMLElement;
	animation: Animation;
	dispose: () => void;
};

const animatedRows = new WeakMap<HTMLElement, () => void>();

function measure(table: TableRef | null, mode: MotionMode): Snapshot | undefined {
	const element = table?.nativeElement;
	const body = element?.querySelector<HTMLTableElement>(':is(.ant-table-content, .ant-table-body) > table');
	const viewportElement = body?.parentElement;
	const viewport = viewportElement?.getBoundingClientRect();
	if (!element || !body || !viewport?.width || !viewport.height) return;
	const workspace = element.closest('#workspace')?.getBoundingClientRect();
	const head = viewportElement?.querySelector('thead')?.getBoundingClientRect();
	const topbar = element.closest('.app-shell')?.querySelector('.topbar')?.getBoundingClientRect();
	const clip = {
		top: Math.max(viewport.top, workspace?.top ?? 0, topbar?.bottom ?? 0, head?.bottom ?? 0),
		left: Math.max(viewport.left, workspace?.left ?? 0),
		right: Math.min(viewport.right, workspace?.right ?? window.innerWidth),
		bottom: Math.min(viewport.bottom, workspace?.bottom ?? window.innerHeight)
	};
	const rows = new Map<string, Row>();
	for (const part of body.tBodies) {
		for (const row of part.rows) {
			const key = row.dataset.rowKey;
			if (key === undefined) continue;
			const bounds = row.getBoundingClientRect();
			if (!bounds.width || !bounds.height) continue;
			const visible = bounds.right > clip.left && bounds.left < clip.right &&
				bounds.bottom > clip.top && bounds.top < clip.bottom;
			if (!visible && mode !== 'reorder') continue;
			rows.set(key, {
				element: row,
				bounds,
				visible,
				opacity: animatedRows.has(row) ? Number(getComputedStyle(row).opacity) : 1,
				cells: mode === 'presence' ? Array.from(row.cells, (cell) => cell.getBoundingClientRect().width) : []
			});
		}
	}
	return { table: element, host: element.closest('.ant-app') ?? document.body, viewport, clip, rows };
}

function paintExit({ table, host, clip }: Snapshot, source: Row) {
	if (clip.right <= clip.left || clip.bottom <= clip.top) return;
	const layer = document.createElement('div');
	layer.className = 'table-row-exit';
	layer.setAttribute('aria-hidden', 'true');
	layer.inert = true;
	const frame = table.cloneNode(false) as HTMLDivElement;
	frame.removeAttribute('id');
	const surface = document.createElement('div');
	surface.className = 'ant-table';
	surface.style.background = 'var(--card)';
	const oldTable = document.createElement('table');
	oldTable.style.tableLayout = 'fixed';
	oldTable.style.width = `${source.bounds.width}px`;
	const oldBody = oldTable.createTBody();
	oldBody.className = 'ant-table-tbody';
	const row = source.element.cloneNode(true) as HTMLTableRowElement;
	row.removeAttribute('data-row-key');
	row.removeAttribute('id');
	row.classList.remove('table-row-in-motion');
	row.querySelectorAll('[id]').forEach((node) => node.removeAttribute('id'));
	Array.from(row.cells).forEach((cell, index) => { cell.style.width = `${source.cells[index]}px`; });
	oldBody.append(row);
	surface.append(oldTable);
	frame.append(surface);
	layer.append(frame);
	Object.assign(layer.style, {
		top: `${clip.top}px`,
		left: `${clip.left}px`,
		width: `${clip.right - clip.left}px`,
		height: `${clip.bottom - clip.top}px`
	});
	Object.assign(frame.style, {
		position: 'absolute',
		top: `${source.bounds.top - clip.top}px`,
		left: `${source.bounds.left - clip.left}px`,
		width: `${source.bounds.width}px`
	});
	host.append(layer);
	return { layer, frame };
}

function play(
	collection: Map<string, Playing>, key: string, element: HTMLElement,
	frames: Keyframe[], duration: number, dispose: () => void
) {
	try {
		const animation = element.animate(frames, { duration, easing: 'ease-in-out' });
		const entry = { animation, element, dispose };
		collection.set(key, entry);
		if (element instanceof HTMLTableRowElement) animatedRows.set(element, () => stop(collection, key));
		animation.onfinish = () => {
			if (collection.get(key) !== entry) return;
			collection.delete(key);
			animatedRows.delete(element);
			dispose();
		};
	} catch {
		dispose();
	}
}

function stop(playing: Map<string, Playing>, key: string) {
	const entry = playing.get(key);
	if (!entry) return;
	playing.delete(key);
	animatedRows.delete(entry.element);
	entry.animation.cancel();
	entry.dispose();
}

function stopAll(playing: Map<string, Playing>) {
	for (const key of playing.keys()) stop(playing, key);
}

const mobile = '(max-width: 991px)';

/** Capture before an explicit table action. Commit its state normally, then animate the painted rows. */
export function useTableRowMotion(
	table: RefObject<TableRef | null>, revision: string | number, scope: string,
	mode: MotionMode = 'presence',
	queryState: QueryState = 'ready'
) {
	const pending = useRef<Pending>(undefined);
	const active = useRef(new Map<string, Playing>());
	const exits = useRef(new Map<string, Playing>());
	const reduced = useReducedMotion();
	const reorder = mode === 'reorder';
	const awaitingQuery = mode === 'query';
	const presence = mode === 'presence';
	const renderedGeneration = currentAuthGeneration();

	function capture(nextRevision: string | number, event?: Event, anchorKey?: string) {
		const previous = pending.current;
		pending.current = undefined;
		if (mode === 'off' || nextRevision === revision || typeof Element.prototype.animate !== 'function') return;
		const generation = currentAuthGeneration();
		if (generation !== renderedGeneration) return;
		const start = measure(table.current, mode);
		const sameScope = previous?.generation === generation && previous.scope === scope;
		pending.current = {
			generation,
			scope,
			revision: nextRevision,
			geometry: awaitingQuery
				? (start?.rows.size ? snapshotGeometry(start) : sameScope ? previous?.geometry : undefined)
				: start,
			visualSource: awaitingQuery ? undefined : start,
			anchorKey,
			keyboard: event !== undefined && (!(event instanceof MouseEvent) || event.detail === 0)
		};
	}

	useLayoutEffect(() => {
		if (mode === 'off') return;
		const stopMotion = () => {
			pending.current = undefined;
			stopAll(active.current);
			stopAll(exits.current);
		};
		const generation = currentAuthGeneration();
		const stopSession = subscribeSession(() => {
			if (currentAuthGeneration() !== generation) stopMotion();
		});
		window.addEventListener('resize', stopMotion);
		if (presence) window.addEventListener('scroll', stopMotion, true);
		return () => {
			stopSession();
			window.removeEventListener('resize', stopMotion);
			if (presence) window.removeEventListener('scroll', stopMotion, true);
			stopMotion();
		};
	}, [scope, reduced, mode, presence]);

	useLayoutEffect(() => {
		const previous = pending.current;
		if (!previous) return;
		if (previous.scope !== scope || previous.generation !== currentAuthGeneration()) {
			pending.current = undefined;
			return;
		}
		if (awaitingQuery && previous.revision !== revision) return;
		if (awaitingQuery && queryState === 'loading') {
			stopAll(active.current);
			return;
		}
		pending.current = undefined;
		if (previous.revision !== revision || queryState === 'failed') return;
		const { geometry, visualSource } = previous;
		const moving = active.current;
		const departing = exits.current;
		stopAll(moving);
		// Sorting and filtering can both move the same keyed rows. Freeze their
		// painted geometry at capture and settle the previous animation once.
		for (const row of visualSource?.rows.values() ?? []) animatedRows.get(row.element)?.();
		const end = measure(table.current, mode);

		const compact = window.matchMedia(mobile).matches;
		const anchor = previous.anchorKey ? end?.rows.get(previous.anchorKey)?.bounds.bottom : undefined;
		const pointerDuration = previous.anchorKey ? (compact ? 300 : 200) : (compact ? 270 : 180);
		const keyboardDuration = compact ? 200 : 150;
		const duration = reduced ? 150 : previous.keyboard ? keyboardDuration : pointerDuration;
		const viewportTop = end?.viewport.top ?? 0;
		let entering = 0;
		for (const [key, to] of end?.rows ?? []) {
			const from = geometry?.rows.get(key);
			if (reorder && (!from || !(from.visible || to.visible))) continue;
			const returning = departing.get(key)?.element;
			const bounds = returning ? returning.getBoundingClientRect() : from?.bounds;
			const opacity = returning ? Number(getComputedStyle(returning).opacity) : from?.opacity;
			stop(departing, key);
			if (!bounds) {
				const frames: Keyframe[] = [{ opacity: 0 }];
				if (!reduced) {
					frames.push({ opacity: 0, offset: 0.5 + Math.min(entering++, 2) * 25 / duration });
					if (anchor !== undefined) frames[0].translate = `0px ${Math.min(0, anchor - to.bounds.top)}px`;
				}
				frames.push({ opacity: 1, translate: frames[0].translate ? 'none' : undefined });
				play(moving, key, to.element, frames, duration, () => {});
				continue;
			}
			const offset = bounds.top - (geometry?.viewport.top ?? viewportTop) - (to.bounds.top - viewportTop);
			const moved = Math.abs(offset) >= 0.5;
			const translate = !reduced && moved ? `0px ${offset}px` : undefined;
			const firstOpacity = reduced && !presence && moved && opacity === 1 ? 0.75 : opacity;
			if (!translate && firstOpacity === 1) continue;
			to.element.classList.add('table-row-in-motion');
			play(moving, key, to.element, [
				{ translate, opacity: firstOpacity }, { translate: translate ? 'none' : undefined, opacity: 1 }
			], duration, () => to.element.classList.remove('table-row-in-motion'));
		}
		if (!visualSource || !presence) return;
		for (const [key, from] of visualSource.rows) {
			if (end?.rows.has(key) || from.element.isConnected || departing.has(key)) continue;
			const exitClip = anchor === undefined || reduced ? visualSource.clip
				: { ...visualSource.clip, top: Math.max(visualSource.clip.top, anchor) };
			const exit = paintExit({ ...visualSource, clip: exitClip }, from);
			if (!exit) continue;
			const translate = anchor === undefined || reduced ? undefined : `0px ${Math.min(0, anchor - from.bounds.top)}px`;
			play(departing, key, exit.frame, [
				{ opacity: from.opacity, translate: translate ? 'none' : undefined }, { opacity: 0, translate }
			], reduced ? duration : duration * 0.3, () => exit.layer.remove());
		}
	}, [reduced, revision, scope, table, mode, reorder, awaitingQuery, presence, queryState]);

	return capture;
}

/** Capture before an existing insert or removal commits its next rows. */
export function useTableEditMotion(table: RefObject<TableRef | null>, scope: string) {
	const [revision, setRevision] = useState(0);
	const capture = useTableRowMotion(table, revision, scope);

	return (event?: Event) => {
		const next = revision + 1;
		capture(next, event);
		setRevision(next);
	};
}
