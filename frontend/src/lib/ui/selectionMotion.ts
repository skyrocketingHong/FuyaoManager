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
	reducedMotion: boolean
) {
	if (reducedMotion) return indicator.animate([{ opacity: 0.45 }, { opacity: 1 }], { duration: 150 });

	const movingRight = from.left + from.width / 2 < to.left + to.width / 2;
	const front = 0.65;
	const back = 0.35;
	const left = from.left + (to.left - from.left) * (movingRight ? back : front);
	const fromRight = from.left + from.width;
	const toRight = to.left + to.width;
	const right = fromRight + (toRight - fromRight) * (movingRight ? front : back);
	const height = (from.height + to.height) * 0.5 * 0.85;
	const centerY = (from.top + from.height / 2 + to.top + to.height / 2) / 2;
	const frame = (bounds: PillBounds, offset: number) => ({
		offset,
		transform: `translate(${bounds.left - to.left}px, ${bounds.top - to.top}px) scale(${bounds.width / to.width}, ${bounds.height / to.height})`
	});
	return indicator.animate([
		frame(from, 0),
		frame({ left, top: centerY - height / 2, width: right - left, height }, 0.5),
		frame(to, 1)
	], { duration: selectionDuration(input), easing: 'ease-in-out' });
}
