import type { PillBounds } from './pillMotion';

export type SurfaceInput = 'mouse' | 'touch' | 'keyboard';

export function surfaceDuration(input: SurfaceInput) {
	return input === 'touch' ? 375 : input === 'mouse' ? 250 : 190;
}

export function surfaceFrame(bounds: PillBounds, layout: PillBounds): Keyframe {
	const { width, height, left, top } = layout;
	return {
		transform: `translate(${bounds.left - left}px, ${bounds.top - top}px) scale(${bounds.width / width}, ${bounds.height / height})`
	};
}

export const surfaceEasing = 'cubic-bezier(.32, .72, 0, 1)';
