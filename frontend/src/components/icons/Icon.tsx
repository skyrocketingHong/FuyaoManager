import type { CSSProperties } from 'react';
import { iconDefinitions, type IconName } from './definitions';
import './icons.css';

export type { IconName } from './definitions';

const replays = new WeakMap<SVGGElement, Animation>();

export function replayIcon(control: HTMLElement) {
	const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
	if (preference.matches) return;
	for (const layer of control.querySelectorAll<SVGGElement>('.functional-icon__layer[data-icon-motion]')) {
		const active = layer.dataset.iconMotion;
		if (!active || typeof layer.animate !== 'function') continue;
		const style = getComputedStyle(layer);
		const start = style.transform || 'none';
		const end = style.getPropertyValue('--icon-target').trim() || 'none';
		replays.get(layer)?.cancel();
		const midpoint = end === 'none' ? active : 'none';
		const animation = layer.animate(
			[{ transform: start, easing: 'ease-in-out' }, { transform: midpoint, easing: 'ease-in-out' }, { transform: end }],
			{ duration: 300 }
		);
		replays.set(layer, animation);
		const cancel = (event: MediaQueryListEvent) => {
			if (event.matches) animation.cancel();
		};
		const cleanup = () => {
			preference.removeEventListener('change', cancel);
			if (replays.get(layer) === animation) replays.delete(layer);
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
	return (
		<span className={className ? `functional-icon ${className}` : 'functional-icon'} aria-hidden="true">
			<svg
				data-icon={name}
				width={size}
				height={size}
				viewBox="0 -2 31 29"
				focusable="false"
				fill="none"
				stroke="currentColor"
				strokeWidth="1.65"
				strokeLinecap="round"
				strokeLinejoin="round"
			>
				<g transform="translate(1.1 -1.9) scale(1.2)">
					{iconDefinitions[name].map(({ path, motion, origin }, index) => (
						<g
							key={path}
							className={index === 0 ? 'functional-icon__layer' : 'functional-icon__layer functional-icon__detail'}
							data-icon-motion={motion}
							style={motion ? { '--icon-motion': motion, transformOrigin: origin } as CSSProperties : undefined}
						>
							<path d={path} />
						</g>
					))}
				</g>
			</svg>
		</span>
	);
}
