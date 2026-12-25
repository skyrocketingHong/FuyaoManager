import type { PillBounds } from './pillBounds';

export type SelectionInput = 'keyboard' | 'mouse' | 'touch';

export function selectionDuration(input: SelectionInput) {
	const duration = globalThis.matchMedia('(max-width: 991px)').matches ? 420 : 280;
	return input === 'keyboard' ? duration * 0.75 : duration;
}

export function animateSelection(
	indicator: HTMLElement,
	from: PillBounds,
	to: PillBounds,
	input: SelectionInput,
	reducedMotion: boolean,
	axis: 'horizontal' | 'vertical' = 'horizontal'
) {
	if (globalThis.matchMedia('(forced-colors: active)').matches) return;
	if (reducedMotion) return indicator.animate([{ opacity: 0.45 }, { opacity: 1 }], { duration: 150 });

	const horizontal = axis === 'horizontal';
	const start = horizontal ? 'left' : 'top';
	const span = horizontal ? 'width' : 'height';
	const crossStart = horizontal ? 'top' : 'left';
	const crossSpan = horizontal ? 'height' : 'width';
	// robot-platform libraries/ui/selectionMotion.ts. Bound the stretch for distant targets.
	const stretch = Math.min(Math.abs(to[start] - from[start]) * 0.35, to[span] * 0.6);
	const length = to[span] + stretch;
	const crossSize = to[crossSpan] * 0.85;
	const midpoint = {
		...to,
		[start]: (from[start] + to[start]) / 2 + (from[span] + to[span]) / 4 - length / 2,
		[span]: length,
		[crossStart]: (from[crossStart] + to[crossStart]) / 2 + (from[crossSpan] + to[crossSpan]) / 4 - crossSize / 2,
		[crossSpan]: crossSize
	};
	const frame = (bounds: PillBounds, offset: number) => ({
		offset,
		transform: `translate(${bounds.left - to.left}px, ${bounds.top - to.top}px) scale(${bounds.width / to.width}, ${bounds.height / to.height})`
	});
	return indicator.animate([
		frame(from, 0),
		frame(midpoint, 0.46),
		frame(to, 1)
	], { duration: selectionDuration(input), easing: 'ease-in-out' });
}
