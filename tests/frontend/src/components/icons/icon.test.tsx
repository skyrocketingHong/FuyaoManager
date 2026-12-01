// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import Icon, { replayIcon } from '../../../../../frontend/src/components/icons/Icon';
import { lineIcons } from '../../../../../frontend/src/components/icons/kubai/line-icons';
import { EFFECTS, type LineEffect } from '../../../../../frontend/src/components/icons/kubai/line-motion.js';

const effectsOf = (fx: LineEffect | LineEffect[] | undefined): LineEffect[] =>
	fx === undefined ? [] : Array.isArray(fx) ? fx : [fx];
const targetsOf = (effect: LineEffect): string[] =>
	effect.on === undefined ? [] : Array.isArray(effect.on) ? (effect.on.flat(2) as string[]) : [effect.on as string];

// A manual frame queue with its own clock: the engine measures its motion
// from performance.now() when it starts, so every frame is delivered at the
// accumulated time rather than the real one.
const frames = new Map<number, FrameRequestCallback>();
let nextFrame = 0;
let clock = 0;
function step(ms: number) {
	const pending = [...frames.values()];
	frames.clear();
	clock += ms;
	for (const callback of pending) callback(clock);
}
function advance(total: number) {
	for (let elapsed = 16; elapsed <= total && frames.size; elapsed += 16) step(16);
}
// A layer is at rest when its transform is an identity about any origin
// (effects turn parts about their own centre) and no stroke is being drawn.
const identity = (transform: string | null) => {
	if (transform === null) return true;
	const match = /^translate\(([-\d.]+) ([-\d.]+)\) rotate\(([-\d.]+)\) scale\(([-\d.]+) ([-\d.]+)\) translate\(([-\d.]+) ([-\d.]+)\)$/.exec(transform);
	if (!match) return false;
	const [x, y, r, sx, sy, x2, y2] = match.slice(1).map(Number);
	return x + x2 === 0 && y + y2 === 0 && r === 0 && sx === 1 && sy === 1;
};
const moving = (icon: SVGSVGElement) =>
	[...icon.querySelectorAll('[data-l]')].some((layer) =>
		!identity(layer.getAttribute('transform')) || layer.hasAttribute('stroke-dasharray')
	);

beforeEach(() => {
	frames.clear();
	clock = performance.now();
	vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
		frames.set(++nextFrame, callback);
		return nextFrame;
	});
	vi.stubGlobal('cancelAnimationFrame', (id: number) => { frames.delete(id); });
});
afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

describe('Kubai Line icon table', () => {
	it('gives every icon a stroke-2 outline and an effect that only names layers it draws', () => {
		for (const [name, definition] of Object.entries(lineIcons)) {
			const layers = definition.w['2'].o;
			expect(layers.length, name).toBeGreaterThan(0);
			const keys = new Set(layers.map((layer) => layer.key));
			for (const effect of effectsOf(definition.fx)) {
				expect(Object.keys(EFFECTS), `${name}: ${effect.t}`).toContain(effect.t);
				for (const target of targetsOf(effect)) {
					if (target !== 'all') expect(keys.has(target), `${name}: ${target}`).toBe(true);
				}
			}
		}
	});

	it('renders each icon as tagged layers so the engine can move them', () => {
		const { container } = render(<Icon name="refreshCw" size={16} />);
		const icon = container.querySelector<SVGSVGElement>('svg[data-icon="refreshCw"]')!;
		expect(icon.getAttribute('viewBox')).toBe('0 0 24 24');
		expect(icon.getAttribute('width')).toBe('16');
		expect(icon.querySelector('[data-l="all"]')).not.toBeNull();
		expect(icon.querySelectorAll('path[stroke="currentColor"]').length).toBeGreaterThan(0);
		// Mask ids are unique per instance and never leak the placeholder.
		expect(icon.innerHTML).not.toContain('__K__');
	});
});

describe('icon motion', () => {
	it('plays for a mouse entering the control, returns to rest, and replays on a later entry', () => {
		const { container, getByText } = render(<button type="button"><Icon name="refreshCw" />Refresh</button>);
		const button = getByText('Refresh');
		const icon = container.querySelector<SVGSVGElement>('svg[data-icon="refreshCw"]')!;
		// Touch and pen wait for the activation instead of the tap that also triggers.
		fireEvent.pointerEnter(button, { pointerType: 'touch' });
		expect(frames.size).toBe(0);
		fireEvent.pointerEnter(button, { pointerType: 'mouse' });
		expect(frames.size).toBe(1);
		// One entry, one playback: entering again while it runs starts nothing.
		fireEvent.pointerEnter(button, { pointerType: 'mouse' });
		expect(frames.size).toBe(1);
		step(80);
		expect(moving(icon)).toBe(true);
		advance(2000);
		expect(frames.size).toBe(0);
		expect(moving(icon)).toBe(false);

		fireEvent.pointerLeave(button, { pointerType: 'mouse' });
		expect(frames.size).toBe(0);
		fireEvent.pointerEnter(button, { pointerType: 'mouse' });
		expect(frames.size).toBe(1);
	});

	it('plays once per activation and keeps a motion already under way', () => {
		const { container, getByText } = render(<button type="button"><Icon name="rocket" />Launch</button>);
		const button = getByText('Launch');
		const icon = container.querySelector<SVGSVGElement>('svg[data-icon="rocket"]')!;
		replayIcon(button);
		expect(frames.size).toBe(1);
		step(80);
		const pose = icon.innerHTML;
		// The motion is already under way: a second activation adds no run.
		replayIcon(button);
		expect(frames.size).toBe(1);
		step(16);
		expect(icon.innerHTML).not.toBe(pose);
		advance(3000);
		expect(frames.size).toBe(0);
		expect(moving(icon)).toBe(false);
		// Once back at rest the next activation plays again.
		replayIcon(button);
		expect(frames.size).toBe(1);
	});

	it('keeps a looping effect running while hovered and ends its cycle after leaving', () => {
		const { getByText } = render(<button type="button"><Icon name="globe" />Web</button>);
		const button = getByText('Web');
		fireEvent.pointerEnter(button, { pointerType: 'mouse' });
		advance(2000);
		expect(frames.size, 'still hovered: the turn keeps looping').toBe(1);
		fireEvent.pointerLeave(button, { pointerType: 'mouse' });
		advance(1000);
		expect(frames.size).toBe(0);
	});

	it('stays still for a disabled control and under reduced motion', () => {
		const matchMedia = window.matchMedia;
		vi.stubGlobal('matchMedia', (query: string) => query === '(prefers-reduced-motion: reduce)'
			? { ...matchMedia(query), matches: true }
			: matchMedia(query));
		const { container, getByText } = render(<button type="button"><Icon name="sun" />Light</button>);
		const button = getByText('Light');
		const icon = container.querySelector<SVGSVGElement>('svg[data-icon="sun"]')!;
		fireEvent.pointerEnter(button, { pointerType: 'mouse' });
		replayIcon(button);
		expect(frames.size).toBe(0);
		expect(moving(icon)).toBe(false);
		button.setAttribute('aria-disabled', 'true');
		fireEvent.pointerEnter(button, { pointerType: 'mouse' });
		replayIcon(button);
		expect(frames.size).toBe(0);
	});
});
