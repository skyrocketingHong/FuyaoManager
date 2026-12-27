// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import {
	createCompositor,
	type Region
} from '../../../../../frontend/src/lib/themes/glass/glassCompositor';
import {
	chooseInk,
	createRenderer,
	resetGlass
} from '../../../../../frontend/src/lib/themes/glass/glassRenderer';
import {
	presetConfig,
	resolveGlass
} from '../../../../../frontend/src/lib/themes/glass/glassConfig';

it('applies the next draft to the existing surface, honors contrast and releases overrides', () => {
	const node = document.createElement('div');
	node.setAttribute('data-glass-content', '');
	const surface = { node };
	const rect = new DOMRect(0, 0, 120, 100);
	const renderer = createRenderer(undefined, () => {});
	const config = resolveGlass({
		light: { blur: 18, tint: '#edfcf4' },
		shape: { followComponent: false, radius: 23 }
	});
	renderer.paint(surface, rect, config, false, undefined, false, false);
	expect(node.style.getPropertyValue('--glass-blur')).toBe('18px');
	expect(node.style.getPropertyValue('--glass-radius')).toBe('23px');
	expect(node.hasAttribute('data-glass-shape')).toBe(true);
	expect(chooseInk(config, false, 0.25)).toBe(true);
	const next = resolveGlass({ light: { opacity: 0, tint: '#111111' } });
	renderer.paint(surface, rect, next, false, undefined, false, false);
	expect(node.style.getPropertyValue('--glass-blur')).toBe('2px');
	expect(node.style.getPropertyValue('--glass-alpha')).toBe('1.0000');
	expect(node.style.getPropertyValue('--glass-base')).toBe('#f5f7fa');
	expect(node.hasAttribute('data-glass-shape')).toBe(false);
	resetGlass(surface);
	expect(node.dataset.glass).toBeUndefined();
	expect(node.style.length).toBe(0);
	renderer.destroy();
});

it('draws all twelve regions, reuses geometry, refreshes texture and clears GPU ownership on loss', () => {
	const canvas = document.createElement('canvas');
	const source = document.createElement('canvas');
	const draw = vi.fn(),
		upload = vi.fn(),
		refresh = vi.fn();
	const gl = new Proxy(
		{
			drawArrays: draw,
			texSubImage2D: upload,
			NO_ERROR: 0,
			getError: () => 0,
			isContextLost: () => false
		} as Record<string, unknown>,
		{
			get(target, key: string) {
				return target[key] ?? (() => true);
			}
		}
	);
	Object.defineProperty(canvas, 'getContext', { value: () => gl });
	const renderer = createCompositor(canvas, refresh)!;
	const regions: Region[] = Array.from({ length: 12 }, (_, i) => ({
		node: document.createElement('div'),
		rect: new DOMRect(i * 45, 10, 42, 36),
		radius: 12,
		tone: [2, 1.2, 1, 1]
	}));
	const bounds = new DOMRect(0, 0, 600, 300);
	const lens = presetConfig('lumno').refraction;
	expect(renderer.draw(source, bounds, regions, lens, true)).toBe(true);
	renderer.draw(source, bounds, regions, lens, false);
	expect(draw).toHaveBeenCalledTimes(12);
	expect(regions.every((r) => r.node.dataset.glassGpu === 'true')).toBe(true);
	renderer.draw(source, bounds, regions.slice(1), lens, true);
	expect(draw).toHaveBeenCalledTimes(23);
	expect(upload).toHaveBeenCalledTimes(1);
	expect(regions[0].node.dataset.glassGpu).toBeUndefined();
	canvas.dispatchEvent(new Event('webglcontextlost'));
	expect(canvas.hidden).toBe(true);
	expect(regions.every((r) => !r.node.dataset.glassGpu)).toBe(true);
	expect(refresh).toHaveBeenCalledOnce();
	renderer.destroy();
	canvas.dispatchEvent(new Event('webglcontextrestored'));
	expect(refresh).toHaveBeenCalledOnce();
});
