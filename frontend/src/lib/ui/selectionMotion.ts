import type { PillBounds } from './pillMotion';

export type SelectionInput = 'keyboard' | 'mouse' | 'touch';

export function selectionDuration(input: SelectionInput) {
	return input === 'keyboard' ? 200 : input === 'touch' ? 420 : 280;
}

export function animateSelection(
	indicator: HTMLElement,
	from: PillBounds,
	to: PillBounds,
	input: SelectionInput,
	reducedMotion: boolean,
	axis: 'horizontal' | 'vertical' = 'horizontal'
) {
	if (reducedMotion) return indicator.animate([{ opacity: 0.45 }, { opacity: 1 }], { duration: 150 });

	const horizontal = axis === 'horizontal';
	const start = horizontal ? 'left' : 'top';
	const span = horizontal ? 'width' : 'height';
	const crossStart = horizontal ? 'top' : 'left';
	const crossSpan = horizontal ? 'height' : 'width';
	const fromEnd = from[start] + from[span];
	const toEnd = to[start] + to[span];
	const forward = to[start] + toEnd >= from[start] + fromEnd;
	const near = from[start] + (to[start] - from[start]) * (forward ? 0.35 : 0.65);
	const far = fromEnd + (toEnd - fromEnd) * (forward ? 0.65 : 0.35);
	const crossSize = (from[crossSpan] + to[crossSpan]) * 0.5 * 0.85;
	const crossCenter = (from[crossStart] + from[crossSpan] / 2 + to[crossStart] + to[crossSpan] / 2) / 2;
	const midpoint = {
		...to,
		[start]: near,
		[span]: far - near,
		[crossStart]: crossCenter - crossSize / 2,
		[crossSpan]: crossSize
	};
	const frame = (bounds: PillBounds, offset: number) => ({
		offset,
		transform: `translate(${bounds.left - to.left}px, ${bounds.top - to.top}px) scale(${bounds.width / to.width}, ${bounds.height / to.height})`
	});
	return indicator.animate([
		frame(from, 0),
		frame(midpoint, 0.5),
		frame(to, 1)
	], { duration: selectionDuration(input), easing: 'ease-in-out' });
}
