// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ConfigProvider, Drawer } from 'antd';
import { useRef, useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { useAnchoredDrawerMotion } from 'manager-ui/motion/useAnchoredDrawerMotion';
import type { DrawerMotionOrigin } from 'manager-ui/motion/useAnchoredDrawerMotion';
import type { SurfaceInput } from '../../../../frontend/src/lib/ui/anchorMotion';

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
});

function Example({ onClosed }: { onClosed: () => void }) {
	const [open, setOpen] = useState(false);
	const [origin, setOrigin] = useState<DrawerMotionOrigin>();
	const title = useRef<HTMLSpanElement>(null);
	const closeInput = useRef<SurfaceInput | undefined>(undefined);
	const motion = useAnchoredDrawerMotion(origin, title, closeInput);
	return (
		<ConfigProvider theme={{ token: { motion: false } }}>
			<button type="button" onClick={({ currentTarget }) => {
				setOrigin({ element: currentTarget, input: 'keyboard' });
				setOpen(true);
			}}>Manage Alex</button>
			<Drawer
				open={open}
				title={<span ref={title} tabIndex={-1}>Alex</span>}
				closable={{ 'aria-label': 'Close profile' }}
				onClose={() => setOpen(false)}
				afterOpenChange={(visible) => { if (!visible) onClosed(); }}
				{...(motion ? { motion, autoFocus: false } : {})}
			/>
		</ConfigProvider>
	);
}

it.each([false, true])('reverses the existing drawer and completes native close with reduced motion %s', async (reduced) => {
	vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
		return this.matches('.ant-drawer-content-wrapper')
			? new DOMRect(150, 0, 450, 680)
			: new DOMRect(120, 96, 32, 32);
	});
	const matchMedia = window.matchMedia.bind(window);
	vi.spyOn(window, 'matchMedia').mockImplementation((query) => {
		const media = matchMedia(query);
		return query === '(prefers-reduced-motion: reduce)' ? { ...media, matches: reduced } : media;
	});
	const previousAnimate = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'animate');
	const surfaces: Array<{ cancel: () => void; finish: () => void; options: KeyframeAnimationOptions; frames: Keyframe[] }> = [];
	Object.defineProperty(HTMLElement.prototype, 'animate', {
		configurable: true,
		value: function (this: HTMLElement, frames: Keyframe[], options: KeyframeAnimationOptions) {
			let finished!: () => void;
			let cancelled!: (reason: Error) => void;
			const motion = {
				finished: new Promise<void>((resolve, reject) => { finished = resolve; cancelled = reject; }),
				cancel: vi.fn(() => cancelled(new Error('cancelled'))),
				finish: () => finished(),
				options,
				frames
			};
			if (this.matches('.ant-drawer-content-wrapper')) surfaces.push(motion);
			return motion;
		}
	});

	try {
		const closed = vi.fn();
		render(<Example onClosed={closed} />);
		const trigger = screen.getByRole('button', { name: 'Manage Alex' });
		trigger.focus();
		fireEvent.click(trigger);
		const dialog = await screen.findByRole('dialog', { name: 'Alex' });
		await waitFor(() => expect(surfaces).toHaveLength(1));
		expect(surfaces[0].options.duration).toBe(reduced ? 150 : 225);
		if (reduced) expect(surfaces[0].frames).toEqual([{ opacity: 0 }, { opacity: 1 }]);
		else expect(surfaces[0].frames[0].transform).toMatch(/^translate\(/);
		expect(document.activeElement).toBe(screen.getByText('Alex'));

		fireEvent.click(screen.getByRole('button', { name: 'Close profile' }));
		await waitFor(() => expect(surfaces).toHaveLength(2));
		expect(surfaces[0].cancel).toHaveBeenCalled();
		expect(dialog.closest('.ant-drawer-content-wrapper')?.hasAttribute('inert')).toBe(true);
		expect(closed).not.toHaveBeenCalled();
		await act(() => { surfaces[1].finish(); });
		await waitFor(() => expect(closed).toHaveBeenCalledTimes(1));
		expect(document.activeElement).toBe(trigger);
	} finally {
		cleanup();
		if (previousAnimate) Object.defineProperty(HTMLElement.prototype, 'animate', previousAnimate);
		else Reflect.deleteProperty(HTMLElement.prototype, 'animate');
	}
});
