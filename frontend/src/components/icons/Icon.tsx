/**
 * Kubai Line functional icons driven by the line style's motion engine
 * (robot-platform frontend/components/platform/sidebar/kubai): each icon
 * names the effect that acts out what it means and aims it at some of its
 * layers (kubai/line-icons.ts, Kubai Icons v2.1.0). The effect plays when
 * the pointer enters the control the icon sits in, or when that control is
 * activated, and always returns to rest. Focus, scrolling, polling and
 * loading keep the static outline; the glyph never takes pointer events or
 * a place in the focus order (the control carries the accessible name).
 */
import { useEffect, useId, useLayoutEffect, useMemo, useRef } from 'react';
import { LINE_VIEWBOX, lineMarkup } from './kubai/line.js';
import { attach, type LineAnimation } from './kubai/line-motion.js';
import { lineIcons, type IconName } from './kubai/line-icons';
import './icons.css';

export type { IconName } from './kubai/line-icons';

const animations = new WeakMap<SVGSVGElement, LineAnimation>();
// The control an icon belongs to: the element whose hover and activation
// play the motion.
const triggers = [
	'button', 'a', 'summary',
	'[role="button"]', '[role="menuitem"]', '[role="menuitemcheckbox"]',
	'[role="radio"]', '[role="tab"]', '[role="switch"]', '[role="option"]'
].join(', ');
const disabled = (node: Element) => node.closest(':disabled, [aria-disabled="true"]') !== null;

/** Plays the motion of every icon inside the control that was just activated. */
export function replayIcon(control: HTMLElement) {
	if (disabled(control)) return;
	for (const glyph of control.querySelectorAll<SVGSVGElement>('svg[data-icon]')) {
		// A motion already under way (the pointer entering started it) keeps
		// its pose: one activation plays the effect once. Reduced motion and
		// unavailable animation are checked by the engine.
		animations.get(glyph)?.play();
	}
}

export default function Icon({ name, size = '1em', className }: {
	name: IconName;
	size?: number | string;
	className?: string;
}) {
	const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');
	const definition = lineIcons[name];
	const ref = useRef<SVGSVGElement>(null);
	const markup = useMemo(
		() => lineMarkup(definition, { variant: 'outline' }).replaceAll('__K__', `kl-${id}`),
		[definition, id]
	);

	useLayoutEffect(() => {
		const svg = ref.current;
		if (!svg) return;
		const trigger: Element = svg.closest(triggers) ?? svg;
		const animation = attach(svg, definition.fx);
		animations.set(svg, animation);
		const enter = (event: PointerEvent) => {
			// Touch and pen play on activation instead; a tap also triggers.
			if (event.pointerType === 'mouse' && !disabled(trigger)) animation.hover(true);
		};
		const leave = () => animation.hover(false);
		const listener = leave as EventListener;
		trigger.addEventListener('pointerenter', enter as EventListener);
		trigger.addEventListener('pointerleave', listener);
		trigger.addEventListener('pointercancel', listener);
		return () => {
			trigger.removeEventListener('pointerenter', enter as EventListener);
			trigger.removeEventListener('pointerleave', listener);
			trigger.removeEventListener('pointercancel', listener);
			animation.stop();
			animations.delete(svg);
		};
	}, [definition]);

	// A motion under way ends at rest when the system asks for less motion.
	const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
	useEffect(() => {
		const stop = () => {
			if (reduce.matches) ref.current && animations.get(ref.current)?.stop();
		};
		reduce.addEventListener('change', stop);
		return () => reduce.removeEventListener('change', stop);
	}, [reduce]);

	return (
		<span className={className ? `functional-icon ${className}` : 'functional-icon'} aria-hidden="true">
			<svg
				ref={ref}
				className="kubai-line"
				data-icon={name}
				width={size}
				height={size}
				viewBox={LINE_VIEWBOX}
				focusable="false"
				fill="none"
				overflow="visible"
				dangerouslySetInnerHTML={{ __html: markup }}
			/>
		</span>
	);
}
