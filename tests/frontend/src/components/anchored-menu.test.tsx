// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ConfigProvider } from 'antd';
import { afterEach, expect, it, vi } from 'vitest';
import { AnchoredMenu } from 'manager-ui/forms';

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
});

it('closes each live menu without waiting for motion and cancels an interrupted exit', async () => {
	const bounds = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
		return this.matches('.ant-dropdown, .ant-dropdown-menu')
			? new DOMRect(140, 130, 150, 72)
			: new DOMRect(140, 96, 32, 32);
	});
	const animatedSurfaces: Array<{ cancel: () => void; finish: () => void }> = [];
	const previousAnimate = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'animate');
	Object.defineProperty(HTMLElement.prototype, 'animate', {
		configurable: true,
		value: function (this: HTMLElement) {
			let finished!: () => void;
			let cancelled!: (reason: Error) => void;
			const motion = {
				finished: new Promise<void>((resolve, reject) => { finished = resolve; cancelled = reject; }),
				cancel: vi.fn(() => cancelled(new Error('cancelled'))),
				finish: () => finished()
			};
			if (this.matches('.ant-dropdown-menu')) animatedSurfaces.push(motion);
			return motion;
		}
	});

	try {
		const choose = vi.fn();
		// Mocked bounds enable antd's click wave, whose separate React root outlives cleanup().
		render(
			<ConfigProvider wave={{ disabled: true }}>
				<AnchoredMenu
					button={{ 'aria-label': 'Actions' }}
					menu={{ items: [{ key: 'choose', label: 'Choose', onClick: choose }] }}
				/>
			</ConfigProvider>
		);
		const trigger = screen.getByRole('button', { name: 'Actions' });
		trigger.focus();
		fireEvent.click(trigger);
		const menu = await screen.findByRole('menu');
		await waitFor(() => expect(animatedSurfaces).toHaveLength(1));
		await waitFor(() => expect(document.activeElement?.closest('[role="menu"]')).toBe(menu));

		fireEvent.keyDown(document.activeElement!, { key: 'Escape', keyCode: 27 });
		expect(trigger.getAttribute('aria-expanded')).toBe('false');
		await waitFor(() => expect(document.activeElement).toBe(trigger));
		await waitFor(() => expect(animatedSurfaces).toHaveLength(2));
		expect(menu.hasAttribute('inert')).toBe(true);

		fireEvent.click(trigger);
		await waitFor(() => expect(animatedSurfaces).toHaveLength(3));
		expect(animatedSurfaces[1].cancel).toHaveBeenCalled();
		expect(menu.hasAttribute('inert')).toBe(false);
		fireEvent.click(screen.getByRole('menuitem', { name: 'Choose' }));
		expect(choose).toHaveBeenCalledTimes(1);
		expect(trigger.getAttribute('aria-expanded')).toBe('false');
		expect(animatedSurfaces).toHaveLength(4);
		await act(() => { animatedSurfaces[3].finish(); });
		expect(menu.closest('.anchored-menu')?.hasAttribute('data-menu-exiting')).toBe(false);
	} finally {
		cleanup();
		bounds.mockRestore();
		if (previousAnimate) Object.defineProperty(HTMLElement.prototype, 'animate', previousAnimate);
		else Reflect.deleteProperty(HTMLElement.prototype, 'animate');
	}
});
