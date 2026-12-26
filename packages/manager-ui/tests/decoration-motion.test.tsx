import { act, renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';
import { useDecorationMotion } from '../src/entries/motion';

const running = { available: true, paused: false };
const paused = { available: true, paused: true };

it('stops input at once and pauses both planes only after their opacity transition', async () => {
	const { result, rerender } = renderHook(useDecorationMotion, { initialProps: running });
	const inputPaused = result.current.isPaused;
	const fade = Promise.withResolvers<void>();
	const stage = document.createElement('div');
	Object.defineProperty(stage, 'getAnimations', { value: () => [
		{ transitionProperty: 'visibility', finished: new Promise(() => {}) },
		{ transitionProperty: 'opacity', finished: fade.promise }
	] });
	result.current.stageRef.current = stage;
	rerender(paused);
	expect(inputPaused()).toBe(true);
	expect(result.current.stageProps['data-paused']).toBe(true);
	expect(result.current.effectsPaused).toBe(false);
	await act(async () => fade.resolve());
	expect(result.current.effectsPaused).toBe(true);
	expect(result.current.stageProps['data-effects-paused']).toBe(true);
	rerender(running);
	expect(inputPaused()).toBe(false);
	expect(result.current.effectsPaused).toBe(false);
});

it('ignores a cancelled fade after reversal and suspends immediately when unavailable', async () => {
	const { result, rerender } = renderHook(useDecorationMotion, { initialProps: running });
	const stage = document.createElement('div');
	let fade = Promise.withResolvers<void>();
	Object.defineProperty(stage, 'getAnimations', { value: () => [
		{ transitionProperty: 'opacity', finished: fade.promise }
	] });
	result.current.stageRef.current = stage;
	rerender(paused);
	const first = fade;
	rerender(running);
	fade = Promise.withResolvers<void>();
	rerender(paused);
	await act(async () => first.reject(new Error('reversed')));
	expect(result.current.effectsPaused).toBe(false);
	rerender({ available: false, paused: false });
	expect(result.current.effectsPaused).toBe(true);
	expect(result.current.stageProps['data-available']).toBeUndefined();
	rerender(running);
	await act(async () => fade.resolve());
	expect(result.current.isPaused()).toBe(false);
	expect(result.current.effectsPaused).toBe(false);
});
