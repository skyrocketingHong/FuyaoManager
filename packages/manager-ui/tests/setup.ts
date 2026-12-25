import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

afterEach(cleanup);

if (!window.matchMedia) {
	window.matchMedia = (query: string) => ({
		matches: false,
		media: query,
		onchange: null,
		addListener: () => {},
		removeListener: () => {},
		addEventListener: () => {},
		removeEventListener: () => {},
		dispatchEvent: () => false
	}) as unknown as MediaQueryList;
}

if (typeof globalThis.ResizeObserver === 'undefined') {
	globalThis.ResizeObserver = class {
		observe() {}
		unobserve() {}
		disconnect() {}
	} as unknown as typeof ResizeObserver;
}

if (typeof Element.prototype.animate !== 'function') {
	Object.defineProperty(Element.prototype, 'animate', {
		configurable: true,
		writable: true,
		value: function () {
			const anim = {
				finished: Promise.resolve(),
				playState: 'finished',
				onfinish: null as null | (() => void),
				cancel() {},
				finish() { this.onfinish?.(); }
			};
			queueMicrotask(() => anim.onfinish?.());
			return anim as unknown as Animation;
		}
	});
}

Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
	configurable: true,
	value: () => null
});
