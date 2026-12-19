// From robot-platform libraries/ui/operationbar/pillMotion.ts.
const openEasing = 'cubic-bezier(0.22, 1, 0.36, 1)';
const closeEasing = 'cubic-bezier(0.32, 0.72, 0, 1)';
export type PillBounds = Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>;

export function samePillBounds(left: PillBounds, right: PillBounds): boolean {
	return (
		left.left === right.left &&
		left.top === right.top &&
		left.width === right.width &&
		left.height === right.height
	);
}

/** Recover the displayed frame before the same transform was applied to the new layout. */
export function rebasePillBounds(
	displayed: PillBounds,
	previous: PillBounds,
	layout: PillBounds
): PillBounds {
	return {
		left: displayed.left + previous.left - layout.left,
		top: displayed.top + previous.top - layout.top,
		width: (displayed.width * previous.width) / layout.width,
		height: (displayed.height * previous.height) / layout.height
	};
}

export function pillMotionDuration(touch: boolean, keyboard: boolean, closing = false) {
	if (closing) return keyboard ? 120 : touch ? 210 : 160;
	return keyboard ? 180 : touch ? 300 : 240;
}

export function collapsedPillTransform(surface: PillBounds, trigger: PillBounds) {
	if (surface.width <= 0 || surface.height <= 0 || trigger.width <= 0 || trigger.height <= 0)
		return;
	const below = surface.top + surface.height / 2 >= trigger.top + trigger.height / 2;
	const overlapLeft = Math.max(surface.left, trigger.left);
	const overlapRight = Math.min(surface.left + surface.width, trigger.left + trigger.width);
	const anchorCenterX =
		overlapRight > overlapLeft
			? (overlapLeft + overlapRight) / 2 - surface.left
			: Math.max(0, Math.min(surface.width, trigger.left + trigger.width / 2 - surface.left));
	const anchorY = below ? 0 : surface.height;
	const scale = surface.width > 520 || surface.height > 360 ? 0.96 : 0.93;
	const shiftY = below ? -6 : 6;
	return {
		x: anchorCenterX * (1 - scale),
		y: anchorY * (1 - scale) + shiftY,
		scaleX: scale,
		scaleY: scale
	};
}

function transformFrame(x: number, y: number, scaleX: number, scaleY: number): Keyframe {
	return {
		transform: `translate(${x}px, ${y}px) scale(${scaleX}, ${scaleY})`,
		transformOrigin: '0 0'
	};
}

// The trigger stays at its actual size, including when Ant Design flips the panel.
export function animatePillBounds(
	node: HTMLElement,
	displayed: PillBounds | undefined,
	trigger: PillBounds | undefined,
	layout: PillBounds,
	closing: boolean,
	duration: number,
	opacity: number
) {
	if (!trigger || !node.animate) return;
	const collapsed = collapsedPillTransform(layout, trigger);
	if (!collapsed) return;
	const compact = transformFrame(collapsed.x, collapsed.y, collapsed.scaleX, collapsed.scaleY);
	const expanded = transformFrame(0, 0, 1, 1);
	const from =
		displayed?.width && displayed.height
			? transformFrame(
					displayed.left - layout.left,
					displayed.top - layout.top,
					displayed.width / layout.width,
					displayed.height / layout.height
				)
			: closing
				? expanded
				: compact;
	try {
		return node.animate(
			closing
				? [
						{ ...from, opacity },
						{ ...compact, opacity: 0 }
					]
				: [
						{ ...from, opacity },
						{ opacity: 1, offset: 0.45 },
						{ ...expanded, opacity: 1 }
					],
			{ duration, easing: closing ? closeEasing : openEasing, fill: closing ? 'both' : 'backwards' }
		);
	} catch {
		return;
	}
}
