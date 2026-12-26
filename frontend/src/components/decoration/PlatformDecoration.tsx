import { useCallback, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Button, Tooltip } from 'antd';
import { useDecorationMotion } from 'manager-ui/motion/useDecorationMotion';
import { t } from '../../lib/i18n/index';
import { Temporal } from '../../lib/time/temporal';
import { decorationState, subscribeDecoration } from '../../lib/ui/decorationPreferences';
import { effectLabel } from '../../lib/ui/decorationCatalog';
import type { DecorationRuntime } from '../../lib/ui/decorationRuntime';
import { useReducedMotion } from '../../lib/ui/useReducedMotion';
import Icon from '../icons/Icon';

const forcedColors = '(forced-colors: active)';
const unavailable = () => '';
const noSubscription = () => () => {};
const isDocumentVisible = () => !document.hidden;
const notVisible = () => false;

function observeVisibility(changed: () => void) {
	document.addEventListener('visibilitychange', changed);
	return () => document.removeEventListener('visibilitychange', changed);
}

function observeSchedule(checkTime: boolean, changed: () => void) {
	const forced = window.matchMedia(forcedColors);
	let timer: number | undefined;
	const update = () => {
		window.clearTimeout(timer);
		if (checkTime && !document.hidden && !forced.matches) {
			timer = window.setTimeout(update, 60_000 - (Temporal.Now.instant().epochMilliseconds % 60_000));
		}
		changed();
	};
	forced.addEventListener('change', update);
	window.addEventListener('focus', update);
	document.addEventListener('visibilitychange', update);
	update();
	return () => {
		forced.removeEventListener('change', update);
		window.removeEventListener('focus', update);
		document.removeEventListener('visibilitychange', update);
		window.clearTimeout(timer);
	};
}

type Scene = ReturnType<DecorationRuntime['mountDecoration']>;

/** The longest run of layers that already rise in the stacking order keeps its nodes, so only the others move. */
function toMove(positions: number[]) {
	const ends: number[] = [];
	const lengths = positions.map(position => {
		let length = 0;
		while (ends[length] !== undefined && ends[length] < position) length += 1;
		ends[length] = position;
		return length;
	});
	const settled = new Set<number>();
	for (let index = positions.length - 1, length = ends.length - 1; index >= 0 && length >= 0; index -= 1) {
		if (lengths[index] === length) { settled.add(index); length -= 1; }
	}
	return positions.map((_, index) => !settled.has(index));
}

function orderTierFrames(host: HTMLElement, order: string[]) {
	for (const stage of host.querySelectorAll<HTMLElement>(':scope > .fuyao-perimeter-stage')) {
		for (const tier of ['season', 'solar', 'festival']) {
			const current = Array.from(stage.querySelectorAll<HTMLElement>(`:scope > .fuyao-perimeter-frame[data-frame-tier="${tier}"]`));
			const wanted = order.map(id => current.find(node => node.dataset.frameEffect === id)).filter((node): node is HTMLElement => node !== undefined);
			if (wanted.every((node, index) => node === current[index])) continue;
			for (const node of wanted) stage.append(node);
		}
	}
}

// Each layer belongs to one host. Older browser modules ignore backgroundHost
// and keep all artwork in the foreground, including the shared perimeter.
function orderLayers(host: HTMLElement, order: string[]) {
	const layers = order.map(id => host.querySelector(`:scope > .fuyao-decoration[data-fuyao-effect="${id}"]`))
		.filter(layer => layer !== null);
	const children = [...host.children];
	const moving = toMove(layers.map(layer => children.indexOf(layer)));
	let anchor: Node | null = null;
	for (let index = layers.length - 1; index >= 0; index -= 1) {
		const layer = layers[index];
		if (moving[index] && layer.nextSibling !== anchor) host.insertBefore(layer, anchor);
		anchor = layer;
	}
	orderTierFrames(host, order);
}

function DecorationStage({ order, available, paused: requestedPause, reduced, mountDecoration }: {
	order: string[]; available: boolean; paused: boolean; reduced: boolean; mountDecoration: DecorationRuntime['mountDecoration'];
}) {
	const { stageRef: foreground, stageProps, effectsPaused: paused } = useDecorationMotion({ available, paused: requestedPause });
	const background = useRef<HTMLDivElement>(null);
	const scenes = useRef(new Map<string, Scene>());
	useLayoutEffect(() => {
		const mounted = scenes.current;
		return () => { for (const scene of mounted.values()) scene.destroy(); mounted.clear(); };
	}, [reduced, mountDecoration]);
	useLayoutEffect(() => {
		const host = foreground.current;
		const backgroundHost = background.current;
		if (!host || !backgroundHost) return;
		const mounted = scenes.current;
		for (const [id, scene] of mounted) if (!order.includes(id)) { scene.destroy(); mounted.delete(id); }
		for (const id of order) {
			if (!mounted.has(id)) mounted.set(id, mountDecoration(host, id, { backgroundHost, reducedMotion: reduced, paused }));
		}
		order.forEach((id, index) => mounted.get(id)?.setPriority?.(index));
		orderLayers(backgroundHost, order);
		orderLayers(host, order);
	}, [order, paused, reduced, mountDecoration]);
	useLayoutEffect(() => { for (const scene of scenes.current.values()) scene.setPaused(paused); }, [paused, reduced, mountDecoration]);
	return <>
		<div ref={background} className="platform-decoration-background" {...stageProps} />
		<div ref={foreground} className="platform-decoration-stage" {...stageProps} />
	</>;
}

// Adapted from robot-platform/frontend/components/platform/PlatformDecoration.tsx.
export function usePlatformDecoration(eligible: boolean, sessionGeneration: number, suspended = false) {
	const { rules, runtime, scheduleEnabled, manualEnabled, manualItems } = useSyncExternalStore(subscribeDecoration, decorationState);
	const available = runtime?.availableEffects;
	const enabled = Boolean(eligible && runtime && available && (
		(scheduleEnabled && rules.some((rule) => rule.enabled && available.has(rule.effect))) ||
		(manualEnabled && manualItems.some((item) => item.enabled !== false && available.has(item.effect)))
	));
	const visible = useSyncExternalStore(enabled ? observeVisibility : noSubscription, isDocumentVisible, notVisible);
	const checkTime = Boolean(scheduleEnabled && rules.some((rule) => rule.enabled && runtime?.availableEffects.has(rule.effect) &&
		(rule.schedule.mode !== 'always' || Boolean(rule.dateRange))));
	const subscribe = useCallback((changed: () => void) => observeSchedule(checkTime, changed), [checkTime]);
	const reduced = useReducedMotion();
	// A local minute also reflects a time-zone change when the window regains focus.
	const minute = useSyncExternalStore(enabled ? subscribe : noSubscription, () => {
		if (!enabled || window.matchMedia(forcedColors).matches) return '';
		return checkTime ? Temporal.Now.plainDateTimeISO().toString({ smallestUnit: 'minute' }) : 'always';
	}, unavailable);
	const active = useMemo(() => {
		if (!minute || !runtime) return [];
		const now = minute === 'always' ? undefined : Temporal.PlainDateTime.from(minute);
		return runtime.selectDisplayEffects({ rules, scheduleEnabled, manualEnabled, manualItems },
			reduced ? runtime.staticEffects : runtime.availableEffects, now);
	}, [minute, reduced, rules, scheduleEnabled, manualEnabled, manualItems, runtime]);
	const [pausedSession, setPausedSession] = useState<number>();
	const paused = pausedSession === sessionGeneration;
	const single = active.length === 1 && runtime?.effects.find(({ id }) => id === active[0]);
	const label = single
		? t(paused ? 'decoration.resume' : 'decoration.pause', { effect: effectLabel(single) })
		: t(paused ? 'decoration.resumeAll' : 'decoration.pauseAll');
	return {
		control: !suspended && active.length > 0 && (
			<Tooltip title={label} trigger={['hover', 'focus']}>
				<Button type="text" className="topbar-icon" aria-label={label}
					icon={<Icon name={paused ? 'play' : 'pause'} size={16} />}
					onClick={() => setPausedSession(paused ? undefined : sessionGeneration)} />
			</Tooltip>
		),
		overlay: active.length > 0 && runtime && (
			<DecorationStage order={active} available={visible && !suspended} paused={paused} reduced={reduced} mountDecoration={runtime.mountDecoration} />
		)
	};
}
