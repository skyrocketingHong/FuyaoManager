// @vitest-environment jsdom
import { expect, it } from 'vitest';
import {
	computeLoginWaveViewport, createLoginWaveStyle, resolveLoginWaveOrigin, zeroBorderStyleOverrides
} from '../../../../../frontend/src/components/auth/loginWave';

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
