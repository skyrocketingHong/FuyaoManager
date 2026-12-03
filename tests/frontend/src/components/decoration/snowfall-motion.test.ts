// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { makeCrystal, snowbankHeight, startSnowfall } from '../../../../../frontend/src/components/decoration/snowfallMotion';

it('releases a dragged crystal from the pointer position and deposits snow beneath the landing', () => {
	const field = document.createElement('div');
	const flake = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
	flake.setAttribute('class', 'platform-snow-crystal');
	field.append(flake);
	document.body.append(field);
	const bank = document.createElementNS('http://www.w3.org/2000/svg', 'path');
	const button = document.createElement('button');
	document.body.append(button);
	Object.defineProperties(field, { clientWidth: { value: 500 }, clientHeight: { value: 400 } });
	vi.spyOn(flake, 'getBoundingClientRect').mockReturnValue(DOMRect.fromRect({ x: 50, y: 40, width: 18, height: 18 }));

	const animations: Array<{
		frames: Keyframe[]; onfinish: (() => void) | null;
		cancel: ReturnType<typeof vi.fn>; pause: ReturnType<typeof vi.fn>; play: ReturnType<typeof vi.fn>;
	}> = [];
	const native = Object.getOwnPropertyDescriptor(Element.prototype, 'animate');
	Object.defineProperty(Element.prototype, 'animate', { configurable: true, value: (frames: Keyframe[]) => {
		const animation = { frames, onfinish: null, cancel: vi.fn(), pause: vi.fn(), play: vi.fn() };
		animations.push(animation);
		return animation;
	} });
	vi.stubGlobal('DOMMatrixReadOnly', class {
		a = 1; b = 0; e = 50; f = 40;
		toString() { return 'matrix(1, 0, 0, 1, 50, 40)'; }
	});
	const point = (type: string, target: Element, options: PointerEventInit = {}) =>
		target.dispatchEvent(new PointerEvent(type, { bubbles: true, isPrimary: true, pointerType: 'mouse',
			pointerId: 1, button: 0, buttons: 1, clientX: 52, clientY: 44, ...options }));

	const motion = startSnowfall(field, bank, [makeCrystal()])!;
	try {
		point('pointerdown', button);
		point('pointerdown', document.body, { pointerType: 'touch' });
		expect(animations[0].cancel).not.toHaveBeenCalled();
		motion.setPaused(true);
		expect(field.hasAttribute('data-snow-paused')).toBe(true);
		expect(animations[0].pause).toHaveBeenCalledOnce();
		point('pointerdown', document.body);
		expect(animations[0].cancel).not.toHaveBeenCalled();
		motion.setPaused(false);
		expect(field.hasAttribute('data-snow-paused')).toBe(false);
		expect(animations[0].play).toHaveBeenCalledOnce();
		point('pointerdown', document.body);
		expect(animations[0].cancel).toHaveBeenCalledOnce();
		point('pointermove', document.body, { clientX: 222, clientY: 104 });
		expect(flake.style.transform).toContain('translate3d(220px,100px,0)');
		point('pointerup', document.body);
		expect(animations[1].frames[0].transform).toContain('translate3d(220px,100px,0)');
		animations[1].onfinish!();
		const points = Array.from(bank.getAttribute('d')!.matchAll(/Q([\d.]+) ([\d.]+)/g), ([, x, y]) => [Number(x), Number(y)]);
		expect(points.some(([x, y]) => x > 135 && x < 200 && y < snowbankHeight)).toBe(true);
		expect(points.every(([x, y]) => (x > 110 && x < 215) || y === snowbankHeight)).toBe(true);
		const settling = animations[2];
		expect(settling.frames[0].transform).toBe(animations[1].frames.at(-1)?.transform);
		expect(settling.frames.map(frame => frame.opacity)).toEqual([1, .70, 0]);
		motion.setPaused(true);
		expect(field.hasAttribute('data-snow-paused')).toBe(true);
		expect(settling.pause).toHaveBeenCalledOnce();
		motion.setPaused(false);
		expect(field.hasAttribute('data-snow-paused')).toBe(false);
		point('pointerdown', document.body);
		expect(settling.cancel).not.toHaveBeenCalled();
		settling.onfinish!();
		expect(animations).toHaveLength(4);
	} finally {
		motion.stop();
		if (native) Object.defineProperty(Element.prototype, 'animate', native);
		else Reflect.deleteProperty(Element.prototype, 'animate');
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
		field.remove();
		button.remove();
	}
	expect(animations[2].cancel).toHaveBeenCalled();
	expect(animations[3].onfinish).toBeNull();
	expect(animations[3].cancel).toHaveBeenCalled();
});

it('accumulates CSS-only snow at each lane and pauses that surface with the layer', () => {
	const field = document.createElement('div');
	Object.defineProperties(field, { clientWidth: { value: 500 }, clientHeight: { value: 400 } });
	const flake = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
	const bank = document.createElementNS('http://www.w3.org/2000/svg', 'path');
	flake.setAttribute('class', 'platform-snow-crystal');
	field.append(flake, bank);
	const motion = startSnowfall(field, bank, [makeCrystal()])!;
	try {
		expect(field.hasAttribute('data-snow-fallback')).toBe(true);
		const empty = bank.getAttribute('d');
		const land = () => flake.dispatchEvent(new Event('animationiteration', { bubbles: true }));
		land();
		const first = bank.getAttribute('d');
		expect(first).not.toBe(empty);
		motion.setPaused(true);
		expect(field.hasAttribute('data-snow-paused')).toBe(true);
		land();
		expect(bank.getAttribute('d')).toBe(first);
		motion.setPaused(false);
		expect(field.hasAttribute('data-snow-paused')).toBe(false);
		land();
		expect(bank.getAttribute('d')).not.toBe(first);
	} finally { motion.stop(); }
	expect(field.hasAttribute('data-snow-fallback')).toBe(false);
});
