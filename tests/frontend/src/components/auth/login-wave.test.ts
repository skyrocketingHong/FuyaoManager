// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createLoginTransition } from 'manager-ui/motion/loginTransition';
import * as waves from 'distortion-waves';
import {
	computeLoginWaveViewport, createLoginWaveEngine, resolveLoginWaveOrigin, zeroBorderStyleOverrides
} from 'manager-ui/motion/loginWave';

const { createLoginWaveStyle } = createLoginWaveEngine(waves);

it('uses a fresh point inside this button and falls back to the button for keyboard or stale input', () => {
	const button = { left: 12, top: 50, width: 200, height: 44 };
	const pointer = { x: 16, y: 68, time: 3 };
	const resolve = (point: typeof pointer | null) => resolveLoginWaveOrigin(button, point, 50, 400, 900);
	expect(resolve(pointer).focus).toEqual({ x: 16, y: 68 });
	expect(resolve(null)).toEqual({ source: { x: 12, y: 50, w: 200, h: 44 }, focus: null });
	expect(resolve({ ...pointer, x: 300 }).focus).toBeNull();
	expect(resolve({ ...pointer, time: -3000 }).focus).toBeNull();
});

it('limits the backing image and keeps the viewport rim and zero-width fields free of black borders', () => {
	const view = computeLoginWaveViewport(8192, 4096, 3, 2048);
	expect(view.canvasWidth).toBe(2048);
	expect(view.canvasHeight).toBe(1024);
	expect(createLoginWaveStyle(view.scale).cornerRadius).toBe(0);
	const style = document.createElement('div').style;
	style.border = '0px solid';
	style.borderRightWidth = '1px';
	expect(zeroBorderStyleOverrides(style)).toEqual({
		'border-top-style': 'none', 'border-left-style': 'none', 'border-bottom-style': 'none'
	});
});

it('excludes every credential field, identity and embedded document before the renderer serializes anything', async () => {
	const root = document.createElement('main');
	root.innerHTML = '<input><textarea></textarea><select></select><span contenteditable></span>' +
		'<p data-wave-private></p><p role="alert"></p><span data-dw-skip></span><canvas data-dw-live></canvas><iframe></iframe><script></script><button></button>';
	root.getBoundingClientRect = () => new DOMRect(0, 0, 800, 600);
	document.body.append(root);
	const captures: Element[] = [];
	const engine = createLoginWaveEngine({
		...waves,
		async snapshot(element, options) {
			for (const child of element.children) {
				if (!options.skip(child)) captures.push(child);
			}
			return { canvas: document.createElement('canvas') };
		}
	});
	try {
		await engine.captureViewportSnapshot(root);
		expect(captures).toEqual([root.querySelector('button')]);
	} finally {
		root.remove();
	}
});

it('keeps the activation handler synchronous and uses a late login frame only on successful continuation', async () => {
	let resolveFrame!: (value: { canvas: HTMLCanvasElement }) => void;
	const frame = new Promise<{ canvas: HTMLCanvasElement }>((resolve) => { resolveFrame = resolve; });
	const snapshot = vi.fn(() => frame);
	const setScreen = vi.fn();
	const dispose = vi.fn();
	const engine = createLoginWaveEngine({
		...waves,
		snapshot,
		WaveRenderer: class {
			ok = true;
			lost = false;
			maxTextureSize = 4096;
			setSize() {}
			setBlur() {}
			setScreen = setScreen;
			dispose = dispose;
			render() {}
		}
	});
	vi.stubGlobal('WebGL2RenderingContext', class {});
	const root = document.createElement('main');
	root.className = 'auth-layout';
	root.getBoundingClientRect = () => new DOMRect(0, 0, 800, 600);
	const button = document.createElement('button');
	root.append(button);
	document.body.append(root);
	try {
		const { prepareLoginWave } = createLoginTransition(engine, '.auth-layout', '#root');
		root.setAttribute('data-motion-paused', '');
		expect(prepareLoginWave(button)).toBeUndefined();
		root.removeAttribute('data-motion-paused');
		const play = prepareLoginWave(button);
		expect(play).toBeTypeOf('function');
		expect(snapshot).not.toHaveBeenCalled();
		await Promise.resolve();
		expect(snapshot).toHaveBeenCalledWith(root, expect.anything());
		expect(document.querySelector('[data-login-wave-overlay]')).toBeNull();
		root.remove();
		play?.();
		expect(setScreen).not.toHaveBeenCalled();
		const canvas = document.createElement('canvas');
		resolveFrame({ canvas });
		await vi.waitFor(() => expect(setScreen).toHaveBeenCalledTimes(1));
		expect(setScreen.mock.calls[0][0]).toBe(canvas);
		expect(setScreen.mock.calls[0].at(-1)).toBe('content');
		expect(snapshot).toHaveBeenCalledTimes(1);
		window.dispatchEvent(new Event('pagehide'));
		expect(dispose).toHaveBeenCalledTimes(1);
		expect(document.querySelector('[data-login-wave-overlay]')).toBeNull();
	} finally {
		window.dispatchEvent(new Event('pagehide'));
		root.remove();
		vi.unstubAllGlobals();
	}
});
