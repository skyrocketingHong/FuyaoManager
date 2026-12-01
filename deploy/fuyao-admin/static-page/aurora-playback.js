// @ts-check
import { auroraCycleMs, createAuroraPainter } from './aurora-painter.js';

/** Draws a still frame or advances it while the page is visible.
 * @param {HTMLCanvasElement} canvas
 */
export function mountAurora(canvas) {
	const context = canvas.getContext('2d');
	if (!context || typeof ResizeObserver !== 'function') return;

	let moving = false;
	let elapsed = 0;
	let frame = 0;
	/** @type {number | undefined} */
	let previousTime;
	/** @type {ReturnType<typeof createAuroraPainter> | undefined} */
	let paint;

	/** @param {number} now */
	function tick(now) {
		if (previousTime !== undefined) elapsed = (elapsed + now - previousTime) % auroraCycleMs;
		previousTime = now;
		paint?.(elapsed / auroraCycleMs);
		frame = requestAnimationFrame(tick);
	}

	function syncPlayback() {
		cancelAnimationFrame(frame);
		previousTime = undefined;
		frame = moving && !document.hidden && paint ? requestAnimationFrame(tick) : 0;
	}

	// The blur hides fine detail, so the canvas needs at most 720px on its
	// long side (and never more than 0.75 of its size on screen).
	const observer = new ResizeObserver(([{ contentRect: { width, height } }]) => {
		if (width === 0 || height === 0) return;
		const scale = Math.min(0.75, 720 / Math.max(width, height));
		const pixelWidth = Math.max(1, Math.round(width * scale));
		const pixelHeight = Math.max(1, Math.round(height * scale));
		const firstPaint = paint === undefined;
		if (!firstPaint && canvas.width === pixelWidth && canvas.height === pixelHeight) return;
		canvas.width = pixelWidth;
		canvas.height = pixelHeight;
		paint = createAuroraPainter(context);
		paint(elapsed / auroraCycleMs);
		if (firstPaint) syncPlayback();
	});

	observer.observe(canvas);
	document.addEventListener('visibilitychange', syncPlayback);
	return {
		/** @param {boolean} value */
		setMoving(value) {
			if (moving === value) return;
			moving = value;
			syncPlayback();
		},
		dispose() {
			cancelAnimationFrame(frame);
			observer.disconnect();
			document.removeEventListener('visibilitychange', syncPlayback);
		}
	};
}
