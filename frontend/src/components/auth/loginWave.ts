// Adapted from robot-platform frontend/components/platform/login/loginWaveEngine.ts
// and LoginWaveOverlay.tsx. Render only the outgoing auth surface above the live destination.
import {
	defaultStyle,
	duration,
	makeParticles,
	newFront,
	particleAt,
	rimLumps,
	smooth,
	snapshot,
	waveFront,
	WaveRenderer,
	type Point,
	type Rect,
	type WaveStyle
} from 'distortion-waves';

export type LoginWavePointer = { x: number; y: number; time: number };

export type LoginWaveViewport = {
	width: number;
	height: number;
	scale: number;
	vw: number;
	vh: number;
	backingScale: number;
	canvasWidth: number;
	canvasHeight: number;
};

// Matches distortion-waves' viewport area normalization and GPU pixel budget.
const referenceArea = 393 * 852;
const maxCanvasPixels = 9_000_000;
const pointerMaxAgeMs = 2000;
const pointerTolerancePx = 8;
const defaultMaxTextureSize = 4096;
const defaultCaptureTimeoutMs = 450;

const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);

export function computeLoginWaveViewport(
	width: number,
	height: number,
	dpr = 1,
	maxTextureSize = defaultMaxTextureSize
): LoginWaveViewport {
	const safeWidth = Math.max(1, width);
	const safeHeight = Math.max(1, height);
	const safeDpr = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
	const safeMaxTexture =
		Number.isFinite(maxTextureSize) && maxTextureSize > 0 ? maxTextureSize : defaultMaxTextureSize;
	const scale = clamp(Math.sqrt((safeWidth * safeHeight) / referenceArea), 0.6, 2.2);
	const backingScale = Math.min(
		safeDpr,
		Math.sqrt(maxCanvasPixels / (safeWidth * safeHeight)),
		safeMaxTexture / safeWidth,
		safeMaxTexture / safeHeight
	);
	return {
		width: safeWidth,
		height: safeHeight,
		scale,
		vw: safeWidth / scale,
		vh: safeHeight / scale,
		backingScale,
		canvasWidth: Math.max(1, Math.round(safeWidth * backingScale)),
		canvasHeight: Math.max(1, Math.round(safeHeight * backingScale))
	};
}

export function createLoginWaveStyle(scale: number): WaveStyle {
	const style = defaultStyle('vertical');
	const rootScale = Math.sqrt(Math.max(scale, 0.25));
	return {
		...style,
		// Full-screen viewport edges have square corners so rim glow and hairline hug every edge cleanly.
		cornerRadius: 0,
		hairlineWidth: style.hairlineWidth / rootScale,
		particleSize: style.particleSize / rootScale
	};
}

export function resolveLoginWaveOrigin(
	buttonRect: Pick<DOMRectReadOnly, 'left' | 'top' | 'width' | 'height'> | null | undefined,
	pointer: LoginWavePointer | null | undefined,
	now: number,
	viewportWidth: number,
	viewportHeight: number
): { source: Rect; focus: Point | null } {
	const source: Rect =
		buttonRect && buttonRect.width > 0 && buttonRect.height > 0
			? { x: buttonRect.left, y: buttonRect.top, w: buttonRect.width, h: buttonRect.height }
			: (() => {
					const w = Math.min(Math.max(viewportWidth - 48, 120), 360);
					const h = 48;
					return {
						x: (viewportWidth - w) / 2,
						y: Math.max(0, viewportHeight * 0.65 - h / 2),
						w,
						h
					};
				})();

	const freshPointer = pointer && now - pointer.time <= pointerMaxAgeMs ? pointer : null;
	const insideButton =
		freshPointer &&
		freshPointer.x >= source.x - pointerTolerancePx &&
		freshPointer.x <= source.x + source.w + pointerTolerancePx &&
		freshPointer.y >= source.y - pointerTolerancePx &&
		freshPointer.y <= source.y + source.h + pointerTolerancePx;

	return {
		source,
		focus: insideButton ? { x: freshPointer.x, y: freshPointer.y } : null
	};
}

function isTransparentColor(color: string | null | undefined) {
	return !color || color === 'transparent' || /(?:,|\/)\s*0(?:\.0+)?%?\s*\)$/.test(color);
}

export function resolveOpaqueBackground(element: Element | null): string {
	if (typeof window !== 'undefined' && typeof getComputedStyle === 'function') {
		for (let current = element; current; current = current.parentElement) {
			const color = getComputedStyle(current).backgroundColor;
			if (!isTransparentColor(color)) return color;
		}
		for (const fallback of [document.body, document.documentElement]) {
			if (!fallback) continue;
			const color = getComputedStyle(fallback).backgroundColor;
			if (!isTransparentColor(color)) return color;
		}
	}
	if (typeof document !== 'undefined' && document.documentElement?.classList.contains('dark')) {
		return '#10151d';
	}
	return '#f2f5fa';
}

export function zeroBorderStyleOverrides(
	style: Pick<
		CSSStyleDeclaration,
		| 'borderTopWidth'
		| 'borderTopStyle'
		| 'borderRightWidth'
		| 'borderRightStyle'
		| 'borderBottomWidth'
		| 'borderBottomStyle'
		| 'borderLeftWidth'
		| 'borderLeftStyle'
		| 'outlineWidth'
		| 'outlineStyle'
	>
): Record<string, string> | undefined {
	let overrides: Record<string, string> | undefined;
	const set = (property: string, value: string) => {
		overrides ??= {};
		overrides[property] = value;
	};
	// Tailwind 4 preflight sets `border: 0 solid` on `*`. distortion-waves' snapshot omits
	// `border-*-width: 0px` when it matches the default div baseline while emitting
	// `border-*-style: solid`, which causes browsers to paint default 3px medium borders.
	if (style.borderTopWidth === '0px' && style.borderTopStyle !== 'none')
		set('border-top-style', 'none');
	if (style.borderRightWidth === '0px' && style.borderRightStyle !== 'none')
		set('border-right-style', 'none');
	if (style.borderBottomWidth === '0px' && style.borderBottomStyle !== 'none')
		set('border-bottom-style', 'none');
	if (style.borderLeftWidth === '0px' && style.borderLeftStyle !== 'none')
		set('border-left-style', 'none');
	if (style.outlineWidth === '0px' && style.outlineStyle !== 'none') set('outline-style', 'none');
	return overrides;
}

async function captureViewportSnapshot(
	root: HTMLElement | null,
	options: {
		maxTextureSize?: number;
		into?: HTMLCanvasElement;
		timeoutMs?: number;
	} = {}
): Promise<HTMLCanvasElement | null> {
	if (!root || !root.isConnected || typeof window === 'undefined') return null;
	const width = window.innerWidth;
	const height = window.innerHeight;
	if (width <= 0 || height <= 0) return null;
	const rect = root.getBoundingClientRect();
	if (rect.width <= 0 || rect.height <= 0) return null;

	const viewport = computeLoginWaveViewport(
		width,
		height,
		window.devicePixelRatio || 1,
		options.maxTextureSize
	);
	const background = resolveOpaqueBackground(root);
	const rootForce: Record<string, string> = {
		'border-radius': '0',
		position: 'absolute',
		left: `${rect.left}px`,
		top: `${rect.top}px`,
		right: 'auto',
		bottom: 'auto',
		margin: '0',
		transform: 'none',
		translate: 'none',
		rotate: 'none',
		scale: 'none',
		opacity: '1',
		visibility: 'visible',
		width: `${rect.width}px`,
		height: `${rect.height}px`,
		'box-sizing': 'border-box',
		'min-width': '0',
		'min-height': '0',
		'max-width': 'none',
		'max-height': 'none'
	};

	const work = snapshot(root, {
		width,
		height,
		scale: viewport.backingScale,
		background,
		// Never serialize a code, credential, user identity or the authenticated workspace.
		skip: (element) =>
			element.matches('input,textarea,select,[contenteditable],[data-wave-private],iframe,script'),
		force: (element) => {
			const borderFix = zeroBorderStyleOverrides(getComputedStyle(element));
			if (element === root) return borderFix ? { ...borderFix, ...rootForce } : rootForce;
			return borderFix;
		},
		into: options.into
	})
		.then((result) => result.canvas)
		.catch(() => null);

	const timeoutMs = options.timeoutMs ?? defaultCaptureTimeoutMs;
	if (timeoutMs <= 0) return work;

	let timer = 0;
	const timeout = new Promise<null>((resolve) => {
		timer = window.setTimeout(() => resolve(null), timeoutMs);
	});
	try {
		return await Promise.race([work, timeout]);
	} finally {
		window.clearTimeout(timer);
	}
}

const motionPreference = '(prefers-reduced-motion: reduce), (forced-colors: active)';

/** Stage in parallel with the ceremony. Only its successful continuation can play this frame. */
export function prepareLoginWave(button: HTMLElement | null, pointer?: LoginWavePointer) {
	const root = button?.closest<HTMLElement>('.auth-layout');
	if (
		!root ||
		!button ||
		typeof WebGL2RenderingContext === 'undefined' ||
		document.hidden ||
		root.hasAttribute('data-motion-paused') ||
		matchMedia(motionPreference).matches
	)
		return;
	const width = window.innerWidth,
		height = window.innerHeight;
	const { source, focus } = resolveLoginWaveOrigin(
		button.getBoundingClientRect(),
		pointer,
		performance.now(),
		width,
		height
	);
	let frame: HTMLCanvasElement | null = null;
	void captureViewportSnapshot(root)
		.then((canvas) => {
			frame = canvas;
		})
		.catch(() => {});
	return () => {
		if (
			document.hidden ||
			root.hasAttribute('data-motion-paused') ||
			width !== innerWidth ||
			height !== innerHeight ||
			matchMedia(motionPreference).matches
		)
			return;
		playLoginWave(source, focus, frame);
	};
}

let stopPrevious: (() => void) | undefined;

function playLoginWave(origin: Rect, focus: Point | null, image: HTMLCanvasElement | null) {
	stopPrevious?.();
	const canvas = document.createElement('canvas');
	canvas.setAttribute('aria-hidden', 'true');
	canvas.className = 'auth-login-wave';
	const preference = matchMedia(motionPreference);
	let renderer: WaveRenderer | undefined;
	let raf = 0;
	let timeout = 0;
	function finish() {
		if (stopPrevious !== finish) return;
		stopPrevious = undefined;
		window.cancelAnimationFrame(raf);
		window.clearTimeout(timeout);
		document.removeEventListener('visibilitychange', finish);
		preference.removeEventListener('change', finish);
		window.removeEventListener('resize', finish);
		window.removeEventListener('pagehide', finish);
		canvas.removeEventListener('webglcontextlost', finish);
		canvas.remove();
		renderer?.dispose();
	}
	stopPrevious = finish;
	try {
		const gl = new WaveRenderer(canvas, { alpha: true });
		renderer = gl;
		if (!gl.ok) return finish();
		const { scale, vw, vh, canvasWidth, canvasHeight } = computeLoginWaveViewport(
			innerWidth,
			innerHeight,
			devicePixelRatio,
			gl.maxTextureSize
		);
		canvas.width = canvasWidth;
		canvas.height = canvasHeight;
		const style = createLoginWaveStyle(scale);
		const source = {
			x: origin.x / scale,
			y: origin.y / scale,
			w: origin.w / scale,
			h: origin.h / scale
		};
		const point = focus ? { x: focus.x / scale, y: focus.y / scale } : null;
		const total = duration(style);
		const particles = makeParticles(style);
		const dots = { data: new Float32Array(particles.length * 3), count: 0 };
		const front = newFront();
		const spot = { x: 0, y: 0, a: 0 };
		gl.setSize(vw, vh);
		gl.setBlur(style.blur);
		if (image) gl.setScreen(image, vw, vh, style.blur, 'content');
		const start = performance.now();
		function tick(now: number) {
			try {
				const progress = Math.max(0, (now - start) / (total * 1000));
				if (progress >= 1 || gl.lost) return finish();
				waveFront(progress, source, vw, vh, style, point, front);
				dots.count = 0;
				if (front.time > 0)
					for (const particle of particles) {
						particleAt(particle, front, source, style, spot);
						if (spot.a <= 0.002) continue;
						const index = dots.count++ * 3;
						dots.data[index] = spot.x;
						dots.data[index + 1] = spot.y;
						dots.data[index + 2] = Math.floor(particle.size * 10) + Math.min(spot.a, 0.999);
					}
				const floor = image && !front.hasCleared ? 1 - smooth(0.08, 0.7, front.moved) : 0;
				gl.render(
					front,
					style,
					rimLumps(progress * total, vw, vh, style.cornerRadius, style.rimPulse),
					dots,
					{ floor, gain: image && !front.hasCleared ? 1 : 0, same: true, round: true }
				);
				raf = requestAnimationFrame(tick);
			} catch {
				finish();
			}
		}
		document.body.append(canvas);
		canvas.addEventListener('webglcontextlost', finish);
		window.addEventListener('pagehide', finish);
		window.addEventListener('resize', finish);
		preference.addEventListener('change', finish);
		document.addEventListener('visibilitychange', finish);
		timeout = window.setTimeout(finish, Math.ceil(total * 1000) + 500);
		tick(start);
	} catch {
		finish();
	}
}
