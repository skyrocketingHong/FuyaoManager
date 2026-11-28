import { useId, type CSSProperties } from 'react';
import { iconDefinitions, type IconName } from './definitions';
import './icons.css';

export type { IconName } from './definitions';

const motions: Partial<Record<IconName, string>> = {
	arrowDown: 'translateY(2px)',
	arrowLeft: 'translateX(-2px)',
	arrowUp: 'translateY(-2px)',
	chevronRight: 'translateX(2px)',
	check: 'scale(1.12)',
	folderUp: 'translateY(-2px)',
	footprints: 'translateY(-2px)',
	panelLeftClose: 'translateX(-2px)',
	panelLeftOpen: 'translateX(2px)',
	refreshCw: 'rotate(90deg)',
	rocket: 'translate(1px, -2px)',
	settings: 'rotate(35deg)',
	upload: 'translateY(-2px)'
};
const replays = new WeakMap<SVGSVGElement, Animation>();

export function replayIcon(control: HTMLElement) {
	const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
	if (preference.matches || control.matches(':disabled, [aria-disabled="true"]')) return;
	for (const glyph of control.querySelectorAll<SVGSVGElement>('svg[data-icon-motion]')) {
		if (typeof glyph.animate !== 'function') continue;
		const style = getComputedStyle(glyph);
		if (style.getPropertyValue('--icon-hover').trim()) continue;
		const start = style.transform || 'none';
		replays.get(glyph)?.cancel();
		const animation = glyph.animate(
			[{ transform: start }, { transform: glyph.dataset.iconMotion }, { transform: 'none' }],
			{ duration: 300, easing: 'ease-in-out' }
		);
		replays.set(glyph, animation);
		const cancel = (event: MediaQueryListEvent) => {
			if (event.matches) animation.cancel();
		};
		const cleanup = () => {
			preference.removeEventListener('change', cancel);
			if (replays.get(glyph) === animation) replays.delete(glyph);
		};
		preference.addEventListener('change', cancel);
		animation.onfinish = cleanup;
		animation.oncancel = cleanup;
	}
}

export default function Icon({ name, size = '1em', className }: {
	name: IconName;
	size?: number | string;
	className?: string;
}) {
	const id = useId();
	const motion = motions[name] ?? 'translateY(-1.5px)';
	const markup = iconDefinitions[name];
	return (
		<span className={className ? `functional-icon ${className}` : 'functional-icon'} aria-hidden="true">
			<svg
				className="kubai-line"
				data-icon={name}
				data-icon-motion={motion}
				width={size}
				height={size}
				viewBox="0 0 24 24"
				focusable="false"
				fill="none"
				overflow="visible"
				style={{ '--icon-motion': motion } as CSSProperties}
				dangerouslySetInnerHTML={{ __html: markup.replaceAll('__K__', id) }}
			/>
		</span>
	);
}
