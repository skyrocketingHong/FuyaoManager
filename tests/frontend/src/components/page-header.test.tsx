/**
 * PageHeader tests: page-published top-bar content follows the provider
 * scope, disappears on unmount, and a scope change (route/site/account
 * switch) invalidates stale records even when their cleanup runs late.
 */
// @vitest-environment jsdom
import { describe, expect, it, beforeAll, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { ConfigProvider } from 'antd';
import {
	PageHeaderProvider,
	PageTabs,
	usePageHeader,
	usePageHeaderContent
} from '../../../../frontend/src/components/PageHeader';

beforeAll(() => {
	if (!window.matchMedia) {
		Object.defineProperty(window, 'matchMedia', {
			writable: true,
			value: (query: string) => ({
				matches: false,
				media: query,
				onchange: null,
				addListener: () => undefined,
				removeListener: () => undefined,
				addEventListener: () => undefined,
				removeEventListener: () => undefined,
				dispatchEvent: () => false
			})
		});
	}
});

afterEach(cleanup);

function Slot() {
	const header = usePageHeaderContent();
	return (
		<div>
			<span data-testid="leading">{header?.leading}</span>
			<span data-testid="content">{header?.content}</span>
			<span data-testid="actions">{header?.actions}</span>
		</div>
	);
}

function Publisher({ tag, enabled = true }: { tag: string; enabled?: boolean }) {
	usePageHeader(
		{
			leading: <button>back-{tag}</button>,
			content: <span>content-{tag}</span>,
			actions: <button>action-{tag}</button>
		},
		enabled
	);
	return null;
}

function Harness({ scope, pages }: { scope: string; pages: string[] }) {
	return (
		<ConfigProvider>
			<PageHeaderProvider scope={scope}>
				<Slot />
				{pages.map((page) => (
					<Publisher key={page} tag={page} />
				))}
			</PageHeaderProvider>
		</ConfigProvider>
	);
}

describe('PageHeader slots', () => {
	it('renders published content and actions into the top bar', () => {
		render(<Harness scope="u1:/sites" pages={['a']} />);
		expect(screen.getByText('content-a')).toBeDefined();
		expect(screen.getByText('back-a')).toBeDefined();
		expect(screen.getByText('action-a')).toBeDefined();
	});

	it('keeps unrelated slots from another publisher', () => {
		function Actions() {
			usePageHeader({ actions: <button>secondary-action</button> });
			return null;
		}
		render(
			<PageHeaderProvider scope="u1:/sites">
				<Slot />
				<Publisher tag="a" />
				<Actions />
			</PageHeaderProvider>
		);
		expect(screen.getByText('content-a')).toBeDefined();
		expect(screen.getByText('back-a')).toBeDefined();
		expect(screen.getByText('secondary-action')).toBeDefined();
	});

	it('removes the entry when the publishing page unmounts', async () => {
		function Switcher() {
			const [page, setPage] = useState('a');
			return (
				<>
					<button onClick={() => setPage('b')}>switch</button>
					<Harness scope="u1:/sites" pages={[page]} />
				</>
			);
		}
		render(<Switcher />);
		expect(screen.getByText('content-a')).toBeDefined();
		fireEvent.click(screen.getByText('switch'));
		await waitFor(() => {
			expect(screen.queryByText('content-a')).toBeNull();
		});
		expect(screen.getByText('content-b')).toBeDefined();
	});

	it('drops stale records published under an older scope', () => {
		const { rerender } = render(<Harness scope="u1:/sites/a" pages={['a']} />);
		expect(screen.getByText('content-a')).toBeDefined();
		// Simulates a fast site switch: the provider scope changed before the
		// old page's cleanup ran — the stale record must not render.
		rerender(<Harness scope="u1:/sites/b" pages={[]} />);
		expect(screen.queryByText('content-a')).toBeNull();
	});
});

it('retargets the shared segmented indicator from its displayed frame', () => {
	const originalBounds = Element.prototype.getBoundingClientRect;
	let currentLeft: number | undefined;
	const bounds = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
		if (this.classList.contains('view-switch-item')) {
			return new DOMRect(this.textContent === 'Alpha' ? 0 : 70, 0, 70, 30);
		}
		if (this.classList.contains('page-tabs-indicator')) {
			return new DOMRect(currentLeft ?? Number.parseFloat(this.style.left), 0, Number.parseFloat(this.style.width) || 0, 30);
		}
		return originalBounds.call(this);
	});
	const cancel = vi.fn();
	const animate = vi.fn((_frames: Keyframe[], _options: KeyframeAnimationOptions) => ({ cancel }));
	const originalAnimate = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'animate');
	Object.defineProperty(HTMLElement.prototype, 'animate', { value: animate, configurable: true });

	function Switcher() {
		const [selected, setSelected] = useState('alpha');
		return (
			<PageTabs
				value={selected}
				onChange={setSelected}
				ariaLabel="Workspace"
				options={[{ value: 'alpha', label: 'Alpha' }, { value: 'beta', label: 'Beta' }]}
			/>
		);
	}

	try {
		const { container, unmount } = render(<Switcher />);
		const marker = container.querySelector('.page-tabs-indicator');
		const alpha = screen.getByRole<HTMLInputElement>('radio', { name: 'Alpha' });
		const beta = screen.getByRole<HTMLInputElement>('radio', { name: 'Beta' });
		fireEvent.keyDown(alpha, { key: 'ArrowRight' });
		expect(beta.checked).toBe(true);
		expect(animate.mock.lastCall?.[1].duration).toBe(200);
		currentLeft = 30;
		fireEvent.keyDown(beta, { key: 'ArrowLeft' });
		expect(alpha.checked).toBe(true);
		expect(cancel).toHaveBeenCalled();
		expect(animate.mock.lastCall?.[0][0].transform).toBe('translate(30px, 0px) scale(1, 1)');
		expect(container.querySelector('.page-tabs-indicator')).toBe(marker);
		unmount();
	} finally {
		bounds.mockRestore();
		if (originalAnimate) Object.defineProperty(HTMLElement.prototype, 'animate', originalAnimate);
		else Reflect.deleteProperty(HTMLElement.prototype, 'animate');
	}
});
